// ---------------------------------------------------------------------------
// East River LeadGen Dashboard — data engine (Next.js / TypeScript)
// Reads both scraper tabs live from Google Sheets and computes all metrics.
// The COLUMN MAP below is the ONLY place to touch when sheet columns change.
// Ported verbatim (logic-identical) from the verified app/sheets.js engine.
// ---------------------------------------------------------------------------
import path from 'path';
import fs from 'fs';
import { google } from 'googleapis';
import { resolveCountry } from './geo';
import type {
  DashboardData,
  Scraper,
  Lead,
  EmailMetrics,
  LinkedInMetrics,
  Combined,
  WarmData,
  WarmLead,
  NameValue,
  SourcePerf,
} from './types';

const SHEET_ID =
  process.env.SHEET_ID || '19ewzV8jrr2uaWJ21kBuoZHwD65uK78wlzWM8mXoR4rk';

// Warm leads live in a SEPARATE spreadsheet — tab "Master Sheet" only.
const WARM_SHEET_ID =
  process.env.WARM_SHEET_ID || '1k40dTnm_-BHJgaPPJ7v4UYFGSahWy4HnuuDmQeZ5dmw';
const WARM_TAB = 'Master Sheet';

// Credentials: prefer inline JSON (GOOGLE_CREDENTIALS_JSON, ideal for Vercel/Cloud
// Run secrets), else a key file path, else the repo-local service-account JSON.
const KEY_PATH =
  process.env.GOOGLE_APPLICATION_CREDENTIALS ||
  path.join(process.cwd(), '..', 'leadgen-dashboard-501110-260d1fe255d4.json');

// The two unified scraper tabs we use (raw "Google Maps" tab is ignored).
export const TABS = [
  { key: 'api', name: 'API Leads Finder' },
  { key: 'gmap', name: 'Google Map Leads' },
] as const;

type TabKey = (typeof TABS)[number]['key'];

interface ColumnMap {
  company: string;
  fullName: string | null;
  firstName: string | null;
  lastName: string | null;
  title: string;
  email: string;
  phone: string;
  linkedinUrl: string;
  seniority: string;
  country: string | null;
  industry: string | null;
  website: string | null;
  emailSent: string;
  open: string;
  reply: string;
  followup: string;
  linkedinSent: string;
  outreachDate: string;
  linkedinAccepted: string;
  linkedinFollowup: string;
  status: string | null;
  lastContacted: string | null;
  firstMessage: string | null;
  followupMessage: string | null;
  [k: string]: string | null;
}

// ---- COLUMN MAP (semantic name -> exact sheet header). Edit here if columns change. ----
const MAP: Record<TabKey, ColumnMap> = {
  api: {
    company: 'company_name', fullName: 'full_name', firstName: 'first_name', lastName: 'last_name',
    title: 'job_title', email: 'email', phone: 'phone', linkedinUrl: 'linkedin_url',
    seniority: 'seniority', country: 'person_country', industry: 'industry', website: 'website',
    emailSent: 'Email Sent', open: 'Open', reply: 'Reply Received', followup: 'Follow up Sent',
    linkedinSent: 'LinkedIn Outreach Sent', outreachDate: 'Outreach Date',
    linkedinAccepted: 'LinkedIn Request Accepted?', linkedinFollowup: 'LinkedIn In-Mail Followup Sent?',
    status: null, lastContacted: 'last_contacted', // email date (latest touch, moves with follow-ups)
    firstMessage: 'First Message', followupMessage: 'Follow-up Message',
    // NOTE: "Delivered" appears twice (email + linkedin) — handled by occurrence, not name.
  },
  gmap: {
    company: 'Company', fullName: null, firstName: 'First Name', lastName: 'Last Name',
    title: 'Job Title', email: 'Email', phone: 'Phone', linkedinUrl: 'LinkedIn',
    seniority: 'Seniority', country: null, industry: null, website: 'Website',
    emailSent: 'Email Sent', open: 'Open', reply: 'Reply Received', followup: 'Follow up Number',
    linkedinSent: 'LinkedIn Outreach Sent', outreachDate: 'Outreach Date',
    linkedinAccepted: 'LinkedIn Request Accepted?', linkedinFollowup: 'LinkedIn In-Mail Followup Sent?',
    status: 'Status', lastContacted: 'last_contacted',
    firstMessage: 'First Message', followupMessage: 'Follow-up Message',
    interestStatus: 'interest_status', instantlyStatus: 'instantly_status',
    openCount: 'email_open_count', replyCount: 'email_reply_count', clickCount: 'email_click_count',
  },
};

const yes = (v: unknown): boolean => String(v ?? '').trim().toLowerCase() === 'yes';
const numv = (v: unknown): number => {
  const n = parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, ''));
  return isNaN(n) ? 0 : n;
};
const rate = (a: number, b: number): number => (b > 0 ? +((a / b) * 100).toFixed(1) : 0);

function authClient() {
  const scopes = ['https://www.googleapis.com/auth/spreadsheets.readonly'];
  // 1) Inline JSON secret (e.g. GOOGLE_CREDENTIALS_JSON on Vercel/Cloud Run).
  const inline = process.env.GOOGLE_CREDENTIALS_JSON;
  if (inline) {
    return new google.auth.GoogleAuth({ credentials: JSON.parse(inline), scopes });
  }
  // 2) Local dev: use the repo-local key file if present (and no ADC configured).
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS && fs.existsSync(KEY_PATH)) {
    return new google.auth.GoogleAuth({ keyFile: KEY_PATH, scopes });
  }
  // 3) Application Default Credentials — either a GOOGLE_APPLICATION_CREDENTIALS
  //    file path, or (keyless) the service account attached to Cloud Run / GCP.
  //    Requires that service account to be shared as a Viewer on the sheet.
  return new google.auth.GoogleAuth({ scopes });
}

/** A real date window (inclusive), ISO yyyy-mm-dd. null = all time. */
export type DateRange = { from: string; to: string } | null;
/** true when d (ISO) falls inside the window; always true when no window. */
const inWindow = (d: string, range: DateRange) =>
  !range || (!!d && d >= range.from && d <= range.to);

// Raw Sheets responses are memoised so changing the date range recomputes from
// cached rows instead of re-hitting the Sheets API.
const RAW_TTL = Number(process.env.CACHE_MS || 8000);
const rawCache: Record<string, { v: unknown; ts: number }> = {};
async function memo<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = rawCache[key];
  const now = Date.now();
  if (hit && now - hit.ts < RAW_TTL) return hit.v as T;
  const v = await fn();
  rawCache[key] = { v, ts: now };
  return v;
}

async function fetchTab(
  sheets: ReturnType<typeof google.sheets>,
  name: string,
): Promise<{ headers: string[]; rows: string[][] }> {
  return memo(`tab:${name}`, async () => {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: SHEET_ID,
      range: `'${name}'!A1:BZ`,
    });
    const values = (res.data.values as string[][]) || [];
    const headers = (values[0] || []).map((h) => String(h).trim());
    const rows = values
      .slice(1)
      .filter((r) => r.some((c) => String(c ?? '').trim() !== ''));
    return { headers, rows };
  });
}

function headerIndex(headers: string[], name: string | null, occ = 0): number {
  if (!name) return -1;
  let c = 0;
  for (let i = 0; i < headers.length; i++) {
    if (headers[i] === name) {
      if (c === occ) return i;
      c++;
    }
  }
  return -1;
}

// `range` filters activity by its REAL sheet date: email metrics by
// last_contacted, LinkedIn metrics by Outreach Date. totalLeads is never
// filtered — the sheet has no "scraped on" date to filter by.
function computeScraper(key: TabKey, headers: string[], rows: string[][], range: DateRange = null): Scraper {
  const m = MAP[key];
  const gi = (name: string | null, occ = 0) => headerIndex(headers, name, occ);
  const cell = (r: string[], name: string | null, occ = 0) => {
    const i = gi(name, occ);
    return i >= 0 && i < r.length ? r[i] : '';
  };
  const emailDelIdx = gi('Delivered', 0); // first Delivered = Email
  const liDelIdx = gi('Delivered', 1); // second Delivered = LinkedIn

  const email = { sent: 0, delivered: 0, opened: 0, replied: 0, followups: 0, followupMessages: 0, totalSends: 0 };
  const linkedin = { sent: 0, delivered: 0, accepted: 0, followup: 0 };
  const country: Record<string, number> = {};
  const qualification = { qualified: 0, disqualified: 0 };
  const trendMap: Record<string, { emailSent: number; emailOpen: number; emailReply: number; emailFollowup: number; liSent: number; liAccepted: number; liFollowup: number }> = {};
  const leads: Lead[] = [];

  for (const r of rows) {
    const eSent = yes(cell(r, m.emailSent));
    const eDel = emailDelIdx >= 0 ? yes(r[emailDelIdx]) : false;
    const eOpen = yes(cell(r, m.open));
    const eReply = yes(cell(r, m.reply));
    const fu = numv(cell(r, m.followup));
    const lSent = yes(cell(r, m.linkedinSent));
    const lDel = liDelIdx >= 0 ? yes(r[liDelIdx]) : false;
    const lAcc = yes(cell(r, m.linkedinAccepted));
    const lFu = yes(cell(r, m.linkedinFollowup));

    // Each channel is dated by its own column — gate that channel's metrics on it.
    const emailDate = parseSheetDate(String(cell(r, m.lastContacted) || '').split(/[ T]/)[0]);
    const od = parseSheetDate(String(cell(r, m.outreachDate) || '').split(/[ T]/)[0]);
    const eIn = inWindow(emailDate, range);
    const lIn = inWindow(od, range);
    const included = !range || eIn || lIn;

    if (eSent && eIn) email.sent++;
    if (eDel && eIn) email.delivered++;
    if (eOpen && eIn) email.opened++;
    if (eReply && eIn) email.replied++;
    if (fu > 0 && eIn) email.followups++; // leads followed up
    if (eIn) email.followupMessages += fu; // B2: total follow-up messages
    if (lSent && lIn) linkedin.sent++;
    if (lDel && lIn) linkedin.delivered++;
    if (lAcc && lIn) linkedin.accepted++;
    if (lFu && lIn) linkedin.followup++;

    if (m.country && included) {
      const c = String(cell(r, m.country) || '').trim();
      if (c) country[c] = (country[c] || 0) + 1;
    }
    if (m.status && included) {
      const s = String(cell(r, m.status) || '').trim().toLowerCase();
      if (s === 'qualified') qualification.qualified++;
      else if (s === 'disqualified') qualification.disqualified++;
    }
    const ensureDay = (d: string) => {
      if (!trendMap[d]) trendMap[d] = { emailSent: 0, emailOpen: 0, emailReply: 0, emailFollowup: 0, liSent: 0, liAccepted: 0, liFollowup: 0 };
      return trendMap[d];
    };
    // Email activity is dated by last_contacted (latest email touch); LinkedIn by Outreach Date.
    if (emailDate && eIn) {
      const t = ensureDay(emailDate);
      if (eSent) t.emailSent++;
      if (eOpen) t.emailOpen++;
      if (eReply) t.emailReply++;
      if (fu > 0) t.emailFollowup++; // count each followed-up lead once (unique, not summed)
    }
    if (od && lIn) {
      const t = ensureDay(od);
      if (lSent) t.liSent++;
      if (lAcc) t.liAccepted++;
      if (lFu) t.liFollowup++;
    }

    const name =
      (m.fullName ? cell(r, m.fullName) : '') ||
      [cell(r, m.firstName), cell(r, m.lastName)].filter(Boolean).join(' ');
    const channel: Lead['channel'] = lSent ? 'li' : eSent ? 'email' : '-';
    // Combined furthest stage — only for mixed-channel tables (Overview / Leads).
    let stage: Lead['stage'] = '-';
    if (eReply) stage = 'Replied';
    else if (lAcc) stage = 'Accepted';
    else if (eOpen) stage = 'Opened';
    else if (lSent || eDel || eSent) stage = 'Sent';
    // Channel-specific statuses — used by the Email / LinkedIn views so email
    // signals ("Opened"/"Replied") never leak into a LinkedIn context, and vice
    // versa. LinkedIn only ever has Accepted or Sent (no "Opened").
    let emailStage: Lead['emailStage'] = '-';
    if (eReply) emailStage = 'Replied';
    else if (eOpen) emailStage = 'Opened';
    else if (eSent || eDel) emailStage = 'Sent';
    let liStage: Lead['liStage'] = '-';
    if (lAcc) liStage = 'Accepted';
    else if (lSent || lDel) liStage = 'Sent';

    if (!included) continue; // outside the selected date window

    leads.push({
      company: String(cell(r, m.company) || '').trim(),
      name: String(name).trim(),
      title: String(cell(r, m.title) || '').trim(),
      email: String(cell(r, m.email) || '').trim(),
      channel,
      stage,
      emailStage,
      liStage,
      phone: String(cell(r, m.phone) || '').trim(),
      seniority: String(cell(r, m.seniority) || '').trim(),
      country: m.country ? String(cell(r, m.country) || '').trim() : '',
      industry: m.industry ? String(cell(r, m.industry) || '').trim() : '',
      website: m.website ? String(cell(r, m.website) || '').trim() : '',
      status: m.status ? String(cell(r, m.status) || '').trim() : '',
      lastContact: od || (m.lastContacted ? String(cell(r, m.lastContacted) || '').trim() : ''),
      linkedinUrl: String(cell(r, m.linkedinUrl) || '').trim(),
      firstMessage: String(cell(r, m.firstMessage) || '').trim(),
      followupMessage: String(cell(r, m.followupMessage) || '').trim(),
      followupCount: fu,
      emailDate: emailDate || '',
      outreachDate: od || '',
    });
  }

  const trend = Object.keys(trendMap)
    .sort()
    .map((d) => ({ date: d, ...trendMap[d] }));

  const emailOut: EmailMetrics = {
    ...email,
    totalSends: email.sent + email.followups, // A2 = emails + UNIQUE followed-up leads (count once, never summed)
    deliveryRate: rate(email.delivered, email.sent),
    openRate: rate(email.opened, email.delivered),
    replyRate: rate(email.replied, email.sent),
  };
  const linkedinOut: LinkedInMetrics = {
    ...linkedin,
    acceptRate: rate(linkedin.accepted, linkedin.sent),
    deliveryRate: rate(linkedin.delivered, linkedin.sent),
  };

  return {
    key,
    name: TABS.find((t) => t.key === key)!.name,
    totalLeads: rows.length,
    hasCountry: !!m.country,
    hasQualification: !!m.status,
    email: emailOut,
    linkedin: linkedinOut,
    qualification: m.status ? qualification : null,
    country: m.country ? country : null,
    trend,
    leads,
  };
}

export // ---- WARM (Master Sheet) ----------------------------------------------------

const splitMulti = (v: unknown): string[] =>
  String(v ?? '').split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);

// bare month-name header rows ("June", "July") that section the sheet
const MONTH_ROW = /^(january|february|march|april|may|june|july|august|september|october|november|december)$/i;

// Robustly normalize a date cell (serial number, M/D/Y, D/M/Y, Y-M-D, or a
// month-name form) to ISO yyyy-mm-dd. Returns '' if it isn't a date.
function parseSheetDate(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s) return '';
  const iso = (y: number, m: number, d: number) =>
    `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  // Google/Excel serial number (days since 1899-12-30)
  if (/^\d{4,6}(\.\d+)?$/.test(s)) {
    const n = parseFloat(s);
    if (n > 20000 && n < 80000) {
      const dt = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000);
      if (!isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
    }
    return '';
  }
  // numeric slash/dash/dot date
  const m = s.match(/^(\d{1,4})[/\-.](\d{1,2})[/\-.](\d{1,4})$/);
  if (m) {
    const p1 = +m[1], p2 = +m[2], p3 = +m[3];
    if (m[1].length === 4) return p2 >= 1 && p2 <= 12 && p3 >= 1 && p3 <= 31 ? iso(p1, p2, p3) : ''; // Y-M-D
    const y = p3 < 100 ? p3 + 2000 : p3;
    let mo = p1, d = p2;
    if (p1 > 12 && p2 <= 12) { d = p1; mo = p2; } // D/M/Y
    return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? iso(y, mo, d) : '';
  }
  // month-name form (e.g. "May 5, 2026" / "5 May 2026")
  if (/[a-z]{3}/i.test(s) && /\d{4}/.test(s)) {
    const dt = new Date(s);
    if (!isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
  }
  return '';
}

// Read the sheet's dropdown (data-validation) option lists, keyed by column index.
async function fetchDropdowns(
  sheets: ReturnType<typeof google.sheets>,
): Promise<Record<number, string[]>> {
  const gr = await sheets.spreadsheets.get({
    spreadsheetId: WARM_SHEET_ID,
    ranges: [`${WARM_TAB}!A1:U12`],
    includeGridData: true,
    fields: 'sheets(data(rowData(values(dataValidation))))',
  });
  const rowData = gr.data.sheets?.[0]?.data?.[0]?.rowData || [];
  const byCol: Record<number, string[]> = {};
  for (const row of rowData) {
    (row.values || []).forEach((cell, ci) => {
      const dv = cell.dataValidation;
      if (dv?.condition?.type === 'ONE_OF_LIST' && dv.condition.values && byCol[ci] === undefined) {
        const opts = dv.condition.values
          .map((v) => v.userEnteredValue)
          .filter((x): x is string => !!x);
        if (opts.length) byCol[ci] = opts;
      }
    });
  }
  return byCol;
}

// count leads by a key, keeping the sheet's dropdown order first, extras after.
function countBy(leads: WarmLead[], keyFn: (l: WarmLead) => string, order: string[] = []): NameValue[] {
  const m: Record<string, number> = {};
  for (const l of leads) {
    const k = keyFn(l);
    if (k) m[k] = (m[k] || 0) + 1;
  }
  const out: NameValue[] = [];
  const seen = new Set<string>();
  for (const k of order) {
    if (m[k] != null) { out.push({ name: k, value: m[k] }); seen.add(k); }
  }
  Object.entries(m)
    .filter(([k]) => !seen.has(k))
    .sort((a, b) => b[1] - a[1])
    .forEach(([k, v]) => out.push({ name: k, value: v }));
  return out;
}

// Service Required is messy free text — the same service is written many
// different ways ("Web Design", "website designer", "Web Developer", a unicode
// "fancy font", etc.). Classify each into a canonical category by keyword
// (checked in priority order — specific niches before the broad Web bucket).
// Anything that matches nothing keeps its own (font/case/space-normalised) name.
const SERVICE_RULES: [RegExp, string][] = [
  [/\bseo\b|search engine optimi/i, 'SEO'],
  [/social media|\bsmm\b|instagram|social platform/i, 'Social Media Marketing'],
  [/\bppc\b|paid search|google ads|paid ads|performance marketing/i, 'Paid Ads / PPC'],
  [/email marketing/i, 'Email Marketing'],
  [/lead gen/i, 'Lead Generation'],
  [/\bai\b|a\.i\.|artificial intelligence|automation|chatbot/i, 'AI / Automation'],
  [/\bapp\b|mobile|\bios\b|android|software develop|application develop/i, 'App / Software Development'],
  [/graphic|brand|logo|ui\/?ux|ux\/?ui|figma|motion design|visual design|packaging/i, 'Graphic / Brand / UI-UX Design'],
  [/digital marketing/i, 'Digital Marketing'],
  [/web|wordpress|shopify|elementor|e-?commerce|woocommerce|landing page|framer|webflow|\bwix\b|squarespace|front.?end|full.?stack|\bcms\b|drupal|\bphp\b|next\.?js|\breact\b/i, 'Web Design / Development'],
];
function serviceCategory(raw: string): string {
  const s = raw.normalize('NFKC').toLowerCase();
  for (const [re, cat] of SERVICE_RULES) if (re.test(s)) return cat;
  return '';
}

// Categorise + count services. Matched → the canonical category label; unmatched
// → its own font/case/whitespace-normalised name (most common original spelling).
function countServices(values: string[], topN: number): NameValue[] {
  const groups: Record<string, number> = {};
  const variants: Record<string, Record<string, number>> = {};
  for (const raw of values) {
    const s = String(raw || '').trim();
    if (!s) continue;
    const cat = serviceCategory(s);
    const key = cat || s.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!key) continue;
    const name = cat || s;
    groups[key] = (groups[key] || 0) + 1;
    if (!variants[key]) variants[key] = {};
    variants[key][name] = (variants[key][name] || 0) + 1;
  }
  return Object.keys(groups)
    .map((k) => ({
      name: Object.entries(variants[k]).sort((a, b) => b[1] - a[1])[0][0],
      value: groups[k],
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, topN);
}

async function getWarm(sheets: ReturnType<typeof google.sheets>, range: DateRange = null): Promise<WarmData> {
  const [vr, dropdowns] = await Promise.all([
    memo('warm:rows', async () =>
      ((await sheets.spreadsheets.values.get({ spreadsheetId: WARM_SHEET_ID, range: `${WARM_TAB}!A1:U` })).data.values as string[][]) || [],
    ),
    memo('warm:dropdowns', () => fetchDropdowns(sheets)),
  ]);
  const rows = vr;
  const H = (rows[0] || []).map((h) => String(h).trim());
  const gi = (name: string) => H.indexOf(name);
  const cell = (r: string[], name: string) => {
    const i = gi(name);
    return i >= 0 && i < r.length ? String(r[i] ?? '').trim() : '';
  };

  const options = {
    source: dropdowns[gi('Source')] || [],
    qualification: dropdowns[gi('Qualification')] || [],
    emailSent: dropdowns[gi('Email Sent')] || [],
    linkedin: dropdowns[gi('LinkedIn')] || [],
    activeLeads: dropdowns[gi('Active Leads')] || [],
    leadStatus: dropdowns[gi('Lead Status')] || [],
  };

  const allLeads: WarmLead[] = [];
  let curDate = ''; // the sheet keeps dates as separator ROWS; carry it down
  for (const r of rows.slice(1)) {
    const firstName = cell(r, 'First Name');
    const fullName = cell(r, 'Full Name');
    const business = cell(r, 'Business Name');
    const emailRaw = cell(r, 'Email');
    const phoneRaw = cell(r, 'Phone');
    const hasContact = firstName || business || phoneRaw || emailRaw;
    // Separator rows carry the date/month in Full Name and have no lead data.
    if (!hasContact) {
      const d = parseSheetDate(fullName);
      if (d) { curDate = d; continue; }              // date-separator row → carry date
      if (MONTH_ROW.test(fullName)) continue;        // month header (e.g. "June") → ignore
      // otherwise: could be a lead with ONLY a Full Name / a status field, or empty
      const hasData = fullName || cell(r, 'Source') || cell(r, 'Service Required')
        || cell(r, 'Qualification') || cell(r, 'Lead Status') || cell(r, 'Details') || cell(r, 'City, State');
      if (!hasData) continue;                        // truly empty row → skip
      // else fall through and count it as a lead (name-only)
    }

    const emails = splitMulti(emailRaw);
    const phones = splitMulti(phoneRaw);
    const cityState = cell(r, 'City, State');
    const emailSentStatus = cell(r, 'Email Sent');
    const emailOpenStatus = cell(r, 'Email Open');
    const linkedin = cell(r, 'LinkedIn');
    const linkedinStatus = cell(r, 'LinkedIn Outreach Status');
    const active = cell(r, 'Active Leads');
    const leadStatus = cell(r, 'Lead Status');

    allLeads.push({
      sno: cell(r, 'S. No.'),
      name: firstName || fullName || '',
      business,
      email: emails[0] || '',
      emails,
      phone: phones[0] || '',
      phones,
      country: resolveCountry(cityState, phoneRaw),
      cityState,
      service: cell(r, 'Service Required'),
      source: cell(r, 'Source'),
      qualification: cell(r, 'Qualification'),
      emailSentStatus,
      emailSent: emailSentStatus.toLowerCase() === 'yes',
      emailOpenStatus,
      opened: /^opened/i.test(emailOpenStatus),
      replied: /replied/i.test(emailOpenStatus) || /replied/i.test(linkedinStatus),
      bounced: /bounce/i.test(emailOpenStatus),
      linkedin,
      linkedinStatus,
      connected: /connected/i.test(linkedinStatus),
      active,
      isActive: !!active,
      leadStatus,
      followup: cell(r, 'Followup Sent?').toLowerCase() === 'yes',
      details: cell(r, 'Details'),
      link: cell(r, 'Informational Link'),
      date: curDate,
    });
  }

  // Apply the selected window — Warm leads are dated by their acquisition date
  // (carried down from the sheet's date-separator rows).
  const leads = range ? allLeads.filter((l) => inWindow(l.date, range)) : allLeads;

  const isQualified = (l: WarmLead) => l.qualification.toLowerCase() === 'yes';
  // "Intrested" is the sheet's (misspelled) positive status — match it exactly,
  // and DON'T let "Not Interested" slip in via a substring match.
  const isInterested = (l: WarmLead) => {
    const s = l.leadStatus.trim().toLowerCase();
    return s === 'intrested' || s === 'interested';
  };
  const isContacted = (l: WarmLead) => l.emailSent || l.linkedin === 'Only Note' || l.linkedin === 'Note & Mail';

  const total = leads.length;
  const qualified = leads.filter(isQualified).length;
  const contacted = leads.filter(isContacted).length;
  const active = leads.filter((l) => l.isActive).length;
  const interested = leads.filter(isInterested).length;

  const bySource: SourcePerf[] = countBy(leads, (l) => l.source, options.source).map((s) => {
    const rowsFor = leads.filter((l) => l.source === s.name);
    return {
      name: s.name,
      total: rowsFor.length,
      qualified: rowsFor.filter(isQualified).length,
      active: rowsFor.filter((l) => l.isActive).length,
      interested: rowsFor.filter(isInterested).length,
    };
  });

  const emailOpenCategory = (l: WarmLead): string => {
    if (l.replied && /replied/i.test(l.emailOpenStatus)) return 'Replied';
    if (l.opened) return 'Opened';
    if (l.bounced) return 'Bounced';
    if (/not opened/i.test(l.emailOpenStatus)) return 'Not Opened';
    if (/tracked|untracked/i.test(l.emailOpenStatus)) return 'Tracked';
    return '';
  };

  // daily trend from the carried-down dates
  // Daily trend keyed by lead-acquisition date, with per-day metrics so each
  // Warm section can plot a timeline relevant to ITS own feature.
  const zeroDay = () => ({ leads: 0, qualified: 0, active: 0, emailSent: 0, opened: 0, replied: 0, linkedinOutreach: 0, connected: 0, followups: 0, interested: 0 });
  const trendMap: Record<string, ReturnType<typeof zeroDay>> = {};
  for (const l of leads) {
    if (!l.date) continue;
    if (!trendMap[l.date]) trendMap[l.date] = zeroDay();
    const t = trendMap[l.date];
    t.leads++;
    if (isQualified(l)) t.qualified++;
    if (l.isActive) t.active++;
    if (l.emailSent) t.emailSent++;
    if (l.opened) t.opened++;
    if (l.replied) t.replied++;
    if (l.linkedin === 'Only Note' || l.linkedin === 'Note & Mail') t.linkedinOutreach++;
    if (l.connected) t.connected++;
    if (l.followup) t.followups++;
    if (isInterested(l)) t.interested++;
  }
  const trend = Object.keys(trendMap).sort().map((d) => ({ date: d, ...trendMap[d] }));
  const dateRange = trend.length ? { from: trend[0].date, to: trend[trend.length - 1].date } : null;

  return {
    total,
    qualified,
    contacted,
    emailSent: leads.filter((l) => l.emailSent).length,
    opened: leads.filter((l) => l.opened).length,
    replied: leads.filter((l) => l.replied).length,
    bounced: leads.filter((l) => l.bounced).length,
    linkedinOutreach: leads.filter((l) => l.linkedin === 'Only Note' || l.linkedin === 'Note & Mail').length,
    connected: leads.filter((l) => l.connected).length,
    active,
    interested,
    followups: leads.filter((l) => l.followup).length,
    qualifiedRate: rate(qualified, total),
    activeRate: rate(active, total),
    bySource,
    byStatus: countBy(leads, (l) => l.leadStatus, options.leadStatus),
    byQualification: countBy(leads, (l) => l.qualification, options.qualification),
    byActiveChannel: countBy(leads, (l) => l.active, options.activeLeads),
    byService: countServices(leads.map((l) => l.service), 12),
    byCountry: countBy(leads, (l) => l.country).slice(0, 12),
    byEmailOpen: countBy(leads, emailOpenCategory, ['Opened', 'Replied', 'Not Opened', 'Bounced', 'Tracked']),
    trend,
    dateRange,
    options,
    leads,
  };
}

export async function getData(range: DateRange = null): Promise<DashboardData> {
  const client = (await authClient().getClient()) as Parameters<
    typeof google.sheets
  >[0]['auth'];
  const sheets = google.sheets({ version: 'v4', auth: client });
  const scrapers: Record<string, Scraper> = {};
  for (const t of TABS) {
    const { headers, rows } = await fetchTab(sheets, t.name);
    scrapers[t.key] = computeScraper(t.key, headers, rows, range);
  }
  const warm = await getWarm(sheets, range);
  const a = scrapers.api;
  const g = scrapers.gmap;
  const c: Combined = {
    totalLeads: a.totalLeads + g.totalLeads,
    email: {
      sent: a.email.sent + g.email.sent,
      delivered: a.email.delivered + g.email.delivered,
      opened: a.email.opened + g.email.opened,
      replied: a.email.replied + g.email.replied,
      followups: a.email.followups + g.email.followups,
      followupMessages: a.email.followupMessages + g.email.followupMessages,
      totalSends: a.email.totalSends + g.email.totalSends,
      deliveryRate: 0,
      openRate: 0,
      replyRate: 0,
    },
    linkedin: {
      sent: a.linkedin.sent + g.linkedin.sent,
      delivered: a.linkedin.delivered + g.linkedin.delivered,
      accepted: a.linkedin.accepted + g.linkedin.accepted,
      followup: a.linkedin.followup + g.linkedin.followup,
      acceptRate: 0,
      deliveryRate: 0,
    },
  };
  c.email.deliveryRate = rate(c.email.delivered, c.email.sent);
  c.email.openRate = rate(c.email.opened, c.email.delivered);
  c.email.replyRate = rate(c.email.replied, c.email.sent);
  c.linkedin.acceptRate = rate(c.linkedin.accepted, c.linkedin.sent);
  c.linkedin.deliveryRate = rate(c.linkedin.delivered, c.linkedin.sent);

  return {
    updatedAt: new Date().toISOString(),
    scrapers: { api: a, gmap: g },
    combined: c,
    warm,
  };
}

export { SHEET_ID };
