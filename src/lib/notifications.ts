// Notification types, localStorage helpers, and change-detection logic.
import type { DashboardData, Lead, WarmLead } from './types';

export type NotifType = 'new_lead' | 'reply' | 'opened' | 'followup' | 'interested' | 'change';

export interface Notification {
  id: string;
  ts: number;
  type: NotifType;
  title: string;
  body: string;
  pipeline: 'cold' | 'warm';
  snos?: string[];
}

export interface WarmLeadFP {
  replied: boolean;
  opened: boolean;
  emailSent: boolean;
  connected: boolean;
  followup: boolean;
  leadStatus: string;
  active: string;
  contentHash?: string; // detects any other field change (optional — old snapshots may lack it)
}

export interface ColdLeadFP {
  stage: string;
  emailStage: string;
  liStage: string;
  followupCount: number;
  rowNum: number;
  name: string;
  company: string;
  contentHash?: string; // detects name/company changes (optional — old snapshots may lack it)
}

export interface DataSnapshot {
  apiLeads: number;
  gmapLeads: number;
  warmLeads: number;
  warmFP: Record<string, WarmLeadFP>;
  apiFP: Record<string, ColdLeadFP>;
  gmapFP: Record<string, ColdLeadFP>;
}

const NOTIF_KEY = 'er-notifications';
const READ_KEY = 'er-notif-read';
const MAX_STORED = 200;
const SNAP_KEY = 'er-snap';
// Increment when ColdLeadFP/WarmLeadFP schema changes in a way that breaks old snapshots.
// Migration in loadSnapshot: keep cold FPs (compatible), clear warm FPs (re-detect recent leads).
const SNAP_VERSION = 4;
// Same event is suppressed if it already fired within this window (prevents repeated 15s-poll noise).
// 2 minutes is enough to cover several polls on unchanged data without blocking rapid real changes.
const DEDUP_WINDOW = 120_000; // 2 minutes
// Max warm lead S.No. seen — stored independently of the snapshot so new leads are detected
// reliably across snapshot resets, version bumps, and hot reloads.
const WARM_MAX_SNO_KEY = 'er-warm-max';

export function saveSnapshot(snap: DataSnapshot): void {
  try {
    localStorage.setItem(SNAP_KEY, JSON.stringify({ snap, ts: Date.now(), v: SNAP_VERSION }));
  } catch { /* storage may be unavailable */ }
}

export function loadSnapshot(): DataSnapshot | null {
  try {
    const raw = localStorage.getItem(SNAP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed.snap) return null;
    const snap = parsed.snap as DataSnapshot;
    if (!parsed.v || parsed.v < SNAP_VERSION) {
      // Migration: preserve cold lead fingerprints (they're schema-compatible) so we don't
      // generate false-positive cold notifications. Clear warm FPs so the date-guarded
      // new-lead check can re-detect leads added in the last NEW_LEAD_DAYS days (e.g. if
      // the baseline was established after those leads were already in the sheet).
      snap.warmFP = {};
      snap.warmLeads = 0;
    }
    return snap;
  } catch { return null; }
}

export function loadMaxWarmSno(): number {
  try { return parseInt(localStorage.getItem(WARM_MAX_SNO_KEY) || '0', 10) || 0; }
  catch { return 0; }
}

export function saveMaxWarmSno(maxSno: number): void {
  try { localStorage.setItem(WARM_MAX_SNO_KEY, String(maxSno)); }
  catch { /* storage may be unavailable */ }
}

export function loadNotifications(): Notification[] {
  try {
    const raw = localStorage.getItem(NOTIF_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as Notification[];
  } catch { return []; }
}

export function saveNotifications(notifs: Notification[]): void {
  try {
    localStorage.setItem(NOTIF_KEY, JSON.stringify(notifs.slice(-MAX_STORED)));
  } catch { /* storage may be unavailable */ }
}

export function getReadTs(): number {
  try { return parseInt(localStorage.getItem(READ_KEY) || '0', 10) || 0; }
  catch { return 0; }
}

export function markRead(): void {
  try { localStorage.setItem(READ_KEY, String(Date.now())); }
  catch { /* ignore */ }
}

/**
 * Remove notifications from newNotifs whose type+pipeline+snos key already appeared in
 * `existing` within the last 2 minutes. Also deduplicates within newNotifs itself.
 * This prevents the same event from inflating the unread counter on every 15-second poll.
 */
export function deduplicateNotifs(newNotifs: Notification[], existing: Notification[]): Notification[] {
  const cutoff = Date.now() - DEDUP_WINDOW;
  const seen = new Set(
    existing
      .filter(n => n.ts > cutoff)
      .map(n => `${n.type}:${n.pipeline}:${(n.snos ?? []).slice().sort().join(',')}`)
  );
  return newNotifs.filter(n => {
    const key = `${n.type}:${n.pipeline}:${(n.snos ?? []).slice().sort().join(',')}`;
    if (seen.has(key)) return false;
    seen.add(key); // also dedup within newNotifs itself
    return true;
  });
}

export function formatRelTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatAbsTime(ts: number): string {
  return new Date(ts).toLocaleString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  });
}

export function formatSnoList(snos: string[]): string {
  if (snos.length === 0) return '';
  if (snos.length === 1) return snos[0];
  const nums = snos.map(s => parseInt(s.replace(/\D/g, ''), 10));
  const allNumeric = nums.every(n => !isNaN(n));
  if (allNumeric) {
    const sorted = [...nums].sort((a, b) => a - b);
    const consecutive = sorted.every((n, i) => i === 0 || n === sorted[i - 1] + 1);
    if (consecutive) return `${sorted[0]}–${sorted[sorted.length - 1]}`;
    if (sorted.length <= 10) {
      if (sorted.length === 2) return `${sorted[0]} and ${sorted[1]}`;
      return `${sorted.slice(0, -1).join(', ')} and ${sorted[sorted.length - 1]}`;
    }
    return `${sorted.slice(0, 5).join(', ')}… (+${sorted.length - 5} more)`;
  }
  if (snos.length === 2) return `${snos[0]} and ${snos[1]}`;
  if (snos.length <= 5) return `${snos.slice(0, -1).join(', ')} and ${snos[snos.length - 1]}`;
  return `${snos.slice(0, 5).join(', ')}… (+${snos.length - 5} more)`;
}

// Content hashes — deterministic string over all fields worth tracking.
// Any field included here will trigger a "lead updated" notification when it changes.
// Fields already covered by dedicated conditions (replied/opened/etc.) are still included
// so that reversals (e.g. removing a check in the sheet) are also caught; the
// alreadyCaptured guard in diffSnapshots prevents double-firing for the forward direction.
function warmHash(l: WarmLead): string {
  return [
    l.name, l.business, l.email, l.phone, l.country, l.service, l.source,
    l.qualification, l.date, l.leadStatus, l.active,
  ].join('§');
}
function coldHash(l: Lead): string {
  // Include stage fields so ANY status change fires a notification,
  // not just the specific Replied / Opened / Accepted transitions.
  return [l.name, l.company, l.stage, l.emailStage, l.liStage, String(l.followupCount)].join('§');
}

// Stable key for a warm lead: prefer sno, fall back to email, then name§business.
// Must match the key used in diffSnapshots.
function warmKey(l: { sno: string; email: string; name: string; business: string }): string {
  return l.sno || l.email || [l.name, l.business].filter(Boolean).join('§');
}

export function makeSnapshot(d: DashboardData): DataSnapshot {
  const warmFP: Record<string, WarmLeadFP> = {};
  for (const l of d.warm.leads) {
    const key = warmKey(l);
    if (!key) continue;
    warmFP[key] = {
      replied: l.replied,
      opened: l.opened,
      emailSent: l.emailSent,
      connected: l.connected,
      followup: l.followup,
      leadStatus: l.leadStatus,
      active: l.active,
      contentHash: warmHash(l),
    };
  }
  const apiFP: Record<string, ColdLeadFP> = {};
  d.scrapers.api.leads.forEach((l, i) => {
    if (!l.email) return;
    apiFP[l.email] = {
      stage: l.stage, emailStage: l.emailStage, liStage: l.liStage,
      followupCount: l.followupCount, rowNum: i + 1, name: l.name, company: l.company,
      contentHash: coldHash(l),
    };
  });
  const gmapFP: Record<string, ColdLeadFP> = {};
  d.scrapers.gmap.leads.forEach((l, i) => {
    if (!l.email) return;
    gmapFP[l.email] = {
      stage: l.stage, emailStage: l.emailStage, liStage: l.liStage,
      followupCount: l.followupCount, rowNum: i + 1, name: l.name, company: l.company,
      contentHash: coldHash(l),
    };
  });
  return {
    apiLeads: d.scrapers.api.totalLeads,
    gmapLeads: d.scrapers.gmap.totalLeads,
    warmLeads: d.warm.total,
    warmFP, apiFP, gmapFP,
  };
}

export function diffSnapshots(
  prev: DataSnapshot,
  curr: DataSnapshot,
  data: DashboardData,
): Notification[] {
  const notifs: Notification[] = [];
  const now = Date.now();
  let seq = 0;
  const id = () => `${now}-${(seq++).toString().padStart(3, '0')}`;

  // ---- WARM LEADS ----
  // Name lookup keyed by warmKey() so notifications show the person's name.
  const warmNameBySno: Record<string, string> = {};
  for (const l of data.warm.leads) {
    const key = warmKey(l);
    if (key) warmNameBySno[key] = l.name || l.business || (l.sno ? `S. No. ${l.sno}` : key);
  }

  const warmNames = (snos: string[]) => {
    const names = snos.map(s => warmNameBySno[s] || `S. No. ${s}`);
    if (names.length === 1) return names[0];
    if (names.length <= 3) return names.join(', ');
    return `${names.slice(0, 3).join(', ')} +${names.length - 3} more`;
  };

  // New warm lead detection is handled in Dashboard.tsx via max-SNO tracking.
  // Here we only detect changes to existing warm leads (replied, opened, status, etc.)

  const warmReplied: string[] = [];
  const warmOpened: string[] = [];
  const warmFollowup: string[] = [];
  const warmConnected: string[] = [];
  const warmUpdated: string[] = [];
  const statusChanged: Record<string, string[]> = {};

  for (const l of data.warm.leads) {
    const key = warmKey(l);
    if (!key || !prev.warmFP[key]) continue;
    const fp = prev.warmFP[key];
    // Use sno for display/highlight; fall back to email or composite key
    const ref = l.sno || key;
    // All conditions are independent — multiple changes on the same lead each fire
    if (!fp.replied && l.replied) warmReplied.push(ref);
    if (!fp.opened && l.opened) warmOpened.push(ref);
    if (!fp.followup && l.followup) warmFollowup.push(ref);
    if (!fp.connected && l.connected) warmConnected.push(ref);
    if (fp.leadStatus !== l.leadStatus && l.leadStatus) {
      const norm = l.leadStatus === 'Intrested' ? 'Interested' : l.leadStatus;
      (statusChanged[norm] = statusChanged[norm] || []).push(ref);
    }
    // Catch-all: any other field change (name, email, phone, country, service, qualification, date)
    // Only fires if none of the specific conditions above already fired for this lead
    if (fp.contentHash !== undefined) {
      const currH = warmHash(l);
      if (fp.contentHash !== currH) {
        const alreadyCaptured =
          warmReplied.includes(ref) || warmOpened.includes(ref) ||
          warmFollowup.includes(ref) || warmConnected.includes(ref) ||
          Object.values(statusChanged).some(snos => snos.includes(ref));
        if (!alreadyCaptured) warmUpdated.push(ref);
      }
    }
  }

  const pushWarm = (snos: string[], type: NotifType, verb: string) => {
    if (!snos.length) return;
    const display = warmNames(snos);
    notifs.push({
      id: id(), ts: now, type, pipeline: 'warm', snos,
      title: snos.length === 1 ? `${display}: ${verb}` : `${snos.length} leads — ${verb}`,
      body: display,
    });
  };
  pushWarm(warmReplied, 'reply', 'has replied');
  pushWarm(warmOpened, 'opened', 'opened the email');
  pushWarm(warmFollowup, 'followup', 'follow-up sent');
  pushWarm(warmConnected, 'change', 'LinkedIn connected');
  pushWarm(warmUpdated, 'change', 'lead updated');

  for (const [status, snos] of Object.entries(statusChanged)) {
    const display = warmNames(snos);
    const isInt = status === 'Interested';
    notifs.push({
      id: id(), ts: now, type: isInt ? 'interested' : 'change', pipeline: 'warm', snos,
      title: snos.length === 1 ? `${display}: status → ${status}` : `${snos.length} leads → ${status}`,
      body: display,
    });
  }

  // ---- COLD LEADS ----
  const diffCold = (src: 'api' | 'gmap', prevFP: Record<string, ColdLeadFP>, leads: Lead[]) => {
    const lbl = src === 'api' ? 'API Finder' : 'GMap';
    const newLeads = leads.filter(l => l.email && !prevFP[l.email]);
    if (newLeads.length > 0) {
      const rowNums = newLeads.map(l => { const i = leads.indexOf(l); return String(i + 1); });
      const emails = newLeads.map(l => l.email).filter(Boolean) as string[];
      const t = formatSnoList(rowNums);
      const names = newLeads.slice(0, 3).map(l => l.name || l.company).filter(Boolean).join(', ');
      notifs.push({
        id: id(), ts: now, type: 'new_lead', pipeline: 'cold', snos: emails,
        title: rowNums.length === 1
          ? `New Lead Added: Row #${rowNums[0]} (${lbl})`
          : `${rowNums.length} New Leads Added (${lbl})`,
        body: names || `Rows ${t}`,
      });
    }

    const replied: { name: string; email: string }[] = [];
    const opened: { name: string; email: string }[] = [];
    const fu: { name: string; email: string }[] = [];
    const accepted: { name: string; email: string }[] = [];
    const updated: { name: string; email: string }[] = [];

    for (const l of leads) {
      if (!l.email || !prevFP[l.email]) continue;
      const fp = prevFP[l.email];
      const nm = l.name || l.company || l.email;
      // Email stage — independent conditions (not else-if)
      if (fp.emailStage !== 'Replied' && l.emailStage === 'Replied') replied.push({ name: nm, email: l.email });
      if (fp.emailStage !== 'Opened' && l.emailStage === 'Opened') opened.push({ name: nm, email: l.email });
      // LinkedIn
      if (fp.liStage !== 'Accepted' && l.liStage === 'Accepted') accepted.push({ name: nm, email: l.email });
      // Follow-up count — explicit Number() coercion guards against sheet type variance
      if (Number(fp.followupCount) < Number(l.followupCount)) fu.push({ name: nm, email: l.email });
      // Catch-all: name or company change not covered above
      if (fp.contentHash !== undefined) {
        const currH = coldHash(l);
        if (fp.contentHash !== currH) {
          const alreadyCaptured =
            replied.some(r => r.email === l.email) || opened.some(o => o.email === l.email) ||
            accepted.some(a => a.email === l.email) || fu.some(f => f.email === l.email);
          if (!alreadyCaptured) updated.push({ name: nm, email: l.email });
        }
      }
    }

    const pushCold = (items: { name: string; email: string }[], type: NotifType, verb: string) => {
      if (!items.length) return;
      const names = items.map(i => i.name);
      const emails = items.map(i => i.email);
      const body = names.length <= 5
        ? names.join(', ')
        : `${names.slice(0, 5).join(', ')}… (+${names.length - 5} more)`;
      notifs.push({
        id: id(), ts: now, type, pipeline: 'cold', snos: emails,
        title: names.length === 1
          ? `${names[0]}: ${verb} (${lbl})`
          : `${names.length} ${verb} (${lbl})`,
        body,
      });
    };
    pushCold(replied, 'reply', 'email replied');
    pushCold(opened, 'opened', 'emails opened');
    pushCold(accepted, 'change', 'LinkedIn accepted');
    pushCold(fu, 'followup', 'follow-ups sent');
    pushCold(updated, 'change', 'lead updated');
  };

  diffCold('api', prev.apiFP, data.scrapers.api.leads);
  diffCold('gmap', prev.gmapFP, data.scrapers.gmap.leads);

  return notifs;
}
