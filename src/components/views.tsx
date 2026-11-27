'use client';
// The five analytical views. Each is a pure function of the live data.
import { useState } from 'react';
import type { DashboardData, Scraper, TrendPoint, Lead, EmailMetrics, LinkedInMetrics } from '@/lib/types';
import { money, pct, initials, cap, byRecent } from '@/lib/format';
import { denseTrend, type DateRange } from '@/lib/format';
import { Kpi, Pctv, DualFunnel, VFunnel, LegendRows, Pill, LeadRow, LeadDetail } from './primitives';
import { AreaTrend, Donut, CompareBars } from './charts';
import { IcUsers, IcMail, IcLinkedin, IcEye, IcReply, IcCheck, IcSend, IcChart, IcClock, IcRepeat, IcLayers, IcDatabase, IcMapPin } from './icons';

const C = { email: '#EA4335', linkedin: '#2477D4', emerald: '#00C470', electric: '#7C5CFC', grey: 'var(--text-3)' };

function ChipEmail({ label }: { label: string }) { return <span className="chip email"><span className="chip-dot" style={{ background: C.email }} />{label}</span>; }
function ChipLi({ label }: { label: string }) { return <span className="chip li"><span className="chip-dot" style={{ background: C.linkedin }} />{label}</span>; }

function mergeTrend(d: DashboardData): TrendPoint[] {
  const map: Record<string, TrendPoint> = {};
  for (const k of ['api', 'gmap'] as const)
    for (const x of d.scrapers[k].trend || []) {
      if (!map[x.date]) map[x.date] = { date: x.date, emailSent: 0, emailOpen: 0, emailReply: 0, emailFollowup: 0, liSent: 0, liAccepted: 0, liFollowup: 0 };
      map[x.date].emailSent += x.emailSent; map[x.date].emailOpen += x.emailOpen; map[x.date].emailReply += x.emailReply; map[x.date].emailFollowup += x.emailFollowup;
      map[x.date].liSent += x.liSent; map[x.date].liAccepted += x.liAccepted; map[x.date].liFollowup += x.liFollowup;
    }
  return Object.keys(map).sort().map((k) => map[k]);
}

// ---- Reusable toggled day-to-day activity chart (Overview + every sub-view) ----
interface ActSeries { key: keyof TrendPoint; label: string; color: string }
interface ActDef { key: string; label: string; series: ActSeries[] }
type DenseTrend = (TrendPoint & { label: string })[];

function ActivityCard({ title, desc, defs, trend }: { title: string; desc: string; defs: ActDef[]; trend: DenseTrend }) {
  const [act, setAct] = useState(defs[0].key);
  const cur = defs.find((d) => d.key === act) || defs[0];
  return (
    <div className="row"><div className="card">
      <div className="card-head">
        <div className="card-title">{title}</div>
        <div className="seg seg-sm">
          {defs.map((d) => <button key={d.key} className={act === d.key ? 'on' : ''} onClick={() => setAct(d.key)}>{d.label}</button>)}
        </div>
      </div>
      <div className="card-desc">{desc}</div>
      <div className="trend-box"><AreaTrend data={trend} series={cur.series} /></div>
      <div className="legend-row legend-center">
        {cur.series.map((s) => <span key={String(s.key)} className="chip" style={{ color: s.color, background: `color-mix(in srgb, ${s.color} 14%, transparent)` }}><span className="chip-dot" style={{ background: s.color }} />{s.label}</span>)}
      </div>
    </div></div>
  );
}

/* ============ OVERVIEW ============ */
// Two framed channel bands (Email = red, LinkedIn = blue).
function ChannelBands({ e, l }: { e: EmailMetrics; l: LinkedInMetrics }) {
  return (
    <>
      <div className="kpi-band email">
        <div className="kpi-band-label"><span className="dot" style={{ background: C.email }} />Email</div>
        <div className="kpi-grid">
          <Kpi icon={<IcMail />} val={money(e.sent)} label="Emails Sent" sub="leads emailed" />
          <Kpi icon={<IcRepeat />} val={money(e.followups)} label="Total Follow-ups" sub="leads" />
          <Kpi icon={<IcEye />} val={<Pctv v={e.openRate} />} label="Open Rate" sub={`${e.opened} opens`} />
          <Kpi icon={<IcReply />} val={<Pctv v={e.replyRate} />} label="Reply Rate" sub={`${e.replied} replies`} />
        </div>
      </div>
      <div className="kpi-band linkedin">
        <div className="kpi-band-label"><span className="dot" style={{ background: C.linkedin }} />LinkedIn</div>
        <div className="kpi-grid">
          <Kpi icon={<IcLinkedin />} val={money(l.sent)} label="Invites Sent" />
          <Kpi icon={<IcCheck />} val={money(l.accepted)} label="Accepted" sub={`of ${money(l.sent)}`} />
          <Kpi icon={<IcChart />} val={<Pctv v={l.acceptRate} />} label="Accept Rate" />
          <Kpi icon={<IcRepeat />} val={money(l.followup)} label="Total Follow-ups" />
        </div>
      </div>
    </>
  );
}

export function OverviewView({ d, range }: { d: DashboardData; range: DateRange }) {
  const c = d.combined, e = c.email, l = c.linkedin;
  const a = d.scrapers.api, g = d.scrapers.gmap;
  const eMax = e.sent || 1, lMax = l.sent || 1;
  const totalEngaged = e.replied + l.accepted;
  const bestLbl = e.replyRate >= l.acceptRate ? `Email · ${e.replyRate}% reply` : `LinkedIn · ${l.acceptRate}% accept`;
  const trend = denseTrend(mergeTrend(d), range);
  const [sel, setSel] = useState<Lead | null>(null);
  // Source filter for the KPI bands: Combined (default) / API / Google Map.
  const [src, setSrc] = useState<'combined' | 'api' | 'gmap'>('combined');
  const SOURCES = [
    { key: 'combined' as const, label: 'Combined', Icon: IcLayers },
    { key: 'api' as const, label: 'API Leads Finder', Icon: IcDatabase },
    { key: 'gmap' as const, label: 'Google Map Leads', Icon: IcMapPin },
  ];
  const curSrc = SOURCES.find((s) => s.key === src)!;
  const srcE = src === 'api' ? a.email : src === 'gmap' ? g.email : e;
  const srcL = src === 'api' ? a.linkedin : src === 'gmap' ? g.linkedin : l;
  // Recent Activity = strictly newest first by real activity date, no channel bias.
  const withCh = [...(a.leads || []), ...(g.leads || [])].filter((x) => x.channel && x.channel !== '-');
  const recent = byRecent(withCh).slice(0, 6);

  const activityDefs: ActDef[] = [
    { key: 'sent', label: 'Sent', series: [{ key: 'emailSent', label: 'Emails Sent', color: C.email }, { key: 'liSent', label: 'Invites Sent', color: C.linkedin }] },
    { key: 'opens', label: 'Opens', series: [{ key: 'emailOpen', label: 'Email Opens', color: C.email }, { key: 'liAccepted', label: 'LinkedIn Accepted', color: C.linkedin }] },
    { key: 'responses', label: 'Responses', series: [{ key: 'emailReply', label: 'Email Replies', color: C.email }, { key: 'liAccepted', label: 'LinkedIn Accepted', color: C.linkedin }] },
    { key: 'followups', label: 'Follow-ups', series: [{ key: 'emailFollowup', label: 'Email Follow-ups', color: C.email }, { key: 'liFollowup', label: 'LinkedIn Follow-ups', color: C.linkedin }] },
  ];

  return (
    <section className="view">
      <div className="kpi-hero">
        <div className="kpi-hero-main">
          <div className="kpi-hero-ic"><IcUsers /></div>
          <div>
            <div className="kpi-hero-val num">{money(c.totalLeads)}</div>
            <div className="kpi-hero-label">Total Leads Scraped · both scrapers{range ? " · all time" : ""}</div>
          </div>
        </div>
        <div className="kpi-hero-stats">
          <div><div className="hs-val num">{money(a.totalLeads)}</div><div className="hs-lbl"><span className="hs-dot" style={{ background: C.emerald }} />API Leads Finder</div></div>
          <div><div className="hs-val num">{money(g.totalLeads)}</div><div className="hs-lbl"><span className="hs-dot" style={{ background: C.electric }} />Google Map Leads</div></div>
        </div>
      </div>

      <div className="kpi-section">
        <div className="kpi-section-head">
          <div className="kpi-section-ic"><curSrc.Icon /></div>
          <div className="kpi-section-name">{curSrc.label}</div>
          <div className="kpi-section-rule" />
          <div className="seg seg-sm">
            {SOURCES.map((s) => (
              <button key={s.key} className={src === s.key ? 'on' : ''} onClick={() => setSrc(s.key)}>{s.label}</button>
            ))}
          </div>
        </div>
        <ChannelBands e={srcE} l={srcL} />
      </div>

      <div className="row row-2">
        <div className="card">
          <div className="card-head"><div className="card-title">Outreach Funnel</div><div className="legend-row"><ChipEmail label="Email" /><ChipLi label="LinkedIn" /></div></div>
          <div className="card-desc">Conversion at each stage, both channels</div>
          <DualFunnel stages={[
            { name: 'Sent', ev: e.sent, evP: 100, lv: l.sent, lvP: 100, en: money(e.sent), ln: money(l.sent) },
            { name: 'Delivered', ev: e.delivered, evP: pct(e.delivered, eMax), lv: l.delivered, lvP: pct(l.delivered, lMax), en: `${e.deliveryRate}%`, ln: `${l.deliveryRate}%` },
            { name: 'Opened / Accepted', ev: e.opened, evP: pct(e.opened, eMax), lv: l.accepted, lvP: pct(l.accepted, lMax), en: `${e.openRate}%`, ln: `${l.acceptRate}%` },
            { name: <>Replied <span style={{ color: 'var(--text-3)', fontWeight: 400 }}>(email)</span></>, ev: e.replied, evP: pct(e.replied, eMax), lv: 0, lvP: 0, en: `${e.replyRate}%`, ln: '—' },
            { name: 'Follow-ups', ev: e.followups, evP: pct(e.followups, eMax), lv: l.followup, lvP: pct(l.followup, lMax), en: money(e.followups), ln: money(l.followup) },
          ]} />
        </div>
        <div className="card">
          <div className="card-head"><div className="card-title">Channel Split</div></div>
          <div className="card-desc">Engaged leads by outreach channel</div>
          <div className="donut-wrap">
            <Donut centerBig={money(totalEngaged)} centerLabel="Engaged" data={[
              { name: 'Email replies', value: e.replied, color: C.email },
              { name: 'LinkedIn accepts', value: l.accepted, color: C.linkedin },
            ]} />
            <LegendRows
              items={[
                { name: 'Email replies', val: e.replied, pct: pct(e.replied, totalEngaged || 1), color: C.email },
                { name: 'LinkedIn accepts', val: l.accepted, pct: pct(l.accepted, totalEngaged || 1), color: C.linkedin },
              ]}
              footer={<div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}><div className="leg-name" style={{ color: 'var(--text-2)', fontWeight: 500, marginBottom: 2 }}>Best performing</div><div style={{ fontFamily: 'var(--display)', fontWeight: 800, fontSize: 19 }}>{bestLbl}</div></div>}
            />
          </div>
        </div>
      </div>

      <ActivityCard title="Outreach Activity" defs={activityDefs} trend={trend}
        desc="Email is dated by its latest send (last_contacted); LinkedIn by its Outreach Date. Switch “Follow-ups” to see follow-up lines alongside sends." />

      <div className="row"><div className="card card-scroll">
        <div className="card-head" style={{ marginBottom: 14 }}><div className="card-title">Recent Activity</div><span className="card-desc" style={{ margin: 0 }}>Click a lead for full details</span></div>
        <table className="tbl">
          <thead><tr><th>Company</th><th>Channel</th><th>Stage</th><th>Last Contact</th><th>Seniority</th></tr></thead>
          <tbody>{recent.length ? recent.map((ld, i) => <LeadRow key={i} l={ld} cols={['channel', 'stage', 'last', 'seniority']} onClick={() => setSel(ld)} />) : <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-3)', padding: 22 }}>No data yet</td></tr>}</tbody>
        </table>
      </div></div>

      {sel && <LeadDetail lead={sel} onClose={() => setSel(null)} />}
    </section>
  );
}

/* ============ EMAIL ============ */
export function EmailView({ s, range }: { s: Scraper; range: DateRange }) {
  const e = s.email;
  const max = e.sent || 1;
  const notDel = Math.max(0, e.sent - e.delivered);
  const trend = denseTrend(s.trend, range);
  const [sel, setSel] = useState<Lead | null>(null);
  const recent = byRecent((s.leads || []).filter((l) => l.channel === 'email' && l.emailStage !== '-')).slice(0, 8);

  const activityDefs: ActDef[] = [
    { key: 'sent', label: 'Sent', series: [{ key: 'emailSent', label: 'Emails Sent', color: C.email }] },
    { key: 'opens', label: 'Opens', series: [{ key: 'emailOpen', label: 'Email Opens', color: C.email }] },
    { key: 'replies', label: 'Replies', series: [{ key: 'emailReply', label: 'Email Replies', color: C.email }] },
    { key: 'followups', label: 'Follow-ups', series: [{ key: 'emailFollowup', label: 'Email Follow-ups', color: C.email }] },
  ];

  return (
    <section className="view">
      <div className="kpi-grid">
        <Kpi icon={<IcUsers />} val={money(s.totalLeads)} label="Total Leads Scraped" sub={range ? "all time · no scrape date" : undefined} />
        <Kpi icon={<IcMail />} val={money(e.sent)} label="Emails Sent" sub="leads emailed" />
        <Kpi icon={<IcRepeat />} val={money(e.followups)} label="Total Follow-ups" sub="leads" />
        <Kpi icon={<IcSend />} val={money(e.totalSends)} label="Total Email Sends" sub="incl. follow-ups" />
        <Kpi icon={<IcCheck />} val={<Pctv v={e.deliveryRate} />} label="Delivered" sub={money(e.delivered)} />
        <Kpi icon={<IcEye />} val={<Pctv v={e.openRate} />} label="Open Rate" sub={`${e.opened} opens`} />
        <Kpi icon={<IcReply />} val={<Pctv v={e.replyRate} />} label="Reply Rate" sub={`${e.replied} replies`} />
      </div>

      <div className="row row-2">
        <div className="card">
          <div className="card-head"><div className="card-title">Email Conversion Funnel</div><ChipEmail label="Instantly" /></div>
          <div className="card-desc">Stage-by-stage drop-off for email outreach</div>
          <VFunnel chan="email" stages={[
            { name: 'Sent', val: e.sent, pct: 100 },
            { name: 'Delivered', val: e.delivered, pct: pct(e.delivered, max) },
            { name: 'Opened', val: e.opened, pct: pct(e.opened, max) },
            { name: 'Replied', val: e.replied, pct: pct(e.replied, max) },
            { name: 'Follow-up Sent', val: e.followups, pct: pct(e.followups, max) },
          ]} />
        </div>
        <div className="card">
          <div className="card-head"><div className="card-title">Deliverability</div></div>
          <div className="card-desc">Inbox health of sent emails</div>
          <div className="donut-wrap">
            <Donut centerBig={<>{e.deliveryRate}<span style={{ fontSize: 15 }}>%</span></>} centerLabel="Delivered" data={[
              { name: 'Delivered', value: e.delivered, color: C.emerald },
              { name: 'Not delivered', value: notDel, color: C.grey },
            ]} />
            <LegendRows items={[
              { name: 'Delivered', val: e.delivered, pct: pct(e.delivered, e.sent || 1), color: C.emerald },
              { name: 'Not delivered', val: notDel, pct: pct(notDel, e.sent || 1), color: C.grey },
            ]} />
          </div>
        </div>
      </div>

      <ActivityCard title="Email Activity" defs={activityDefs} trend={trend}
        desc="Day-to-day email activity, dated by last_contacted (each email shows on its latest send day). Toggle Sent · Opens · Replies · Follow-ups." />

      <div className="row"><div className="card card-scroll">
        <div className="card-head" style={{ marginBottom: 14 }}><div className="card-title">Recent Email Activity</div><span className="card-desc" style={{ margin: 0 }}>Click a lead for full details</span></div>
        <table className="tbl">
          <thead><tr><th>Company</th><th>Contact</th><th>Email</th><th>Status</th><th>Last Contact</th></tr></thead>
          <tbody>{recent.length ? recent.map((l, i) => (
            <tr key={i} className="clickable" onClick={() => setSel(l)}>
              <td><div className="lead-co"><div className="lead-logo">{initials(l.company)}</div><div className="lead-name">{l.company || '-'}</div></div></td>
              <td className="muted-cell">{l.name || '-'}</td>
              <td className="muted-cell">{l.email || '-'}</td>
              <td><Pill label={l.emailStage} /></td>
              <td className="muted-cell">{l.lastContact || '-'}</td>
            </tr>
          )) : <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-3)', padding: 22 }}>No email activity yet</td></tr>}</tbody>
        </table>
      </div></div>

      {sel && <LeadDetail lead={sel} onClose={() => setSel(null)} />}
    </section>
  );
}

/* ============ LINKEDIN ============ */
export function LinkedinView({ s, range }: { s: Scraper; range: DateRange }) {
  const l = s.linkedin;
  const pending = Math.max(0, l.sent - l.accepted);
  const max = l.sent || 1;
  const trend = denseTrend(s.trend, range);
  const [sel, setSel] = useState<Lead | null>(null);
  const recent = byRecent((s.leads || []).filter((x) => x.channel === 'li')).slice(0, 8);

  const activityDefs: ActDef[] = [
    { key: 'sent', label: 'Invites', series: [{ key: 'liSent', label: 'Invites Sent', color: C.linkedin }] },
    { key: 'accepted', label: 'Accepted', series: [{ key: 'liAccepted', label: 'Accepted', color: C.linkedin }] },
    { key: 'followups', label: 'Follow-ups', series: [{ key: 'liFollowup', label: 'Follow-ups', color: C.linkedin }] },
  ];

  return (
    <section className="view">
      <div className="kpi-grid">
        <Kpi icon={<IcUsers />} val={money(s.totalLeads)} label="Total Leads Scraped" sub={range ? "all time · no scrape date" : undefined} />
        <Kpi icon={<IcLinkedin />} val={money(l.sent)} label="Invites Sent" />
        <Kpi icon={<IcCheck />} val={money(l.accepted)} label="Accepted" />
        <Kpi icon={<IcChart />} val={<Pctv v={l.acceptRate} />} label="Accept Rate" />
        <Kpi icon={<IcRepeat />} val={money(l.followup)} label="Follow-ups Sent" />
        <Kpi icon={<IcClock />} val={money(pending)} label="Pending Accept" />
      </div>

      <div className="row row-2">
        <div className="card">
          <div className="card-head"><div className="card-title">Acceptance Funnel</div><ChipLi label="Co-work" /></div>
          <div className="card-desc">Connection invite journey on LinkedIn</div>
          <VFunnel chan="li" stages={[
            { name: 'Invite Sent', val: l.sent, pct: 100 },
            { name: 'Delivered', val: l.delivered, pct: pct(l.delivered, max) },
            { name: 'Accepted', val: l.accepted, pct: pct(l.accepted, max) },
            { name: 'Follow-up Sent', val: l.followup, pct: pct(l.followup, max) },
          ]} />
        </div>
        <div className="card">
          <div className="card-head"><div className="card-title">Acceptance</div></div>
          <div className="card-desc">Share of invites that were accepted</div>
          <div className="donut-wrap">
            <Donut centerBig={<>{l.acceptRate}<span style={{ fontSize: 15 }}>%</span></>} centerLabel="Accepted" data={[
              { name: 'Accepted', value: l.accepted, color: C.linkedin },
              { name: 'Pending', value: pending, color: C.grey },
            ]} />
            <LegendRows items={[
              { name: 'Accepted', val: l.accepted, pct: pct(l.accepted, l.sent || 1), color: C.linkedin },
              { name: 'Pending', val: pending, pct: pct(pending, l.sent || 1), color: C.grey },
            ]} />
          </div>
        </div>
      </div>

      <ActivityCard title="Invite Activity" defs={activityDefs} trend={trend}
        desc="Day-to-day LinkedIn activity by Outreach Date. Toggle Invites · Accepted · Follow-ups." />

      <div className="row"><div className="card card-scroll">
        <div className="card-head" style={{ marginBottom: 14 }}><div className="card-title">Recent LinkedIn Activity</div><span className="card-desc" style={{ margin: 0 }}>Click a lead for full details</span></div>
        <table className="tbl">
          <thead><tr><th>Contact</th><th>Company</th><th>Status</th><th>Outreach Date</th><th>Seniority</th></tr></thead>
          <tbody>{recent.length ? recent.map((l, i) => (
            <tr key={i} className="clickable" onClick={() => setSel(l)}>
              <td><div className="lead-co"><div className="lead-logo">{initials(l.name || l.company)}</div><div><div className="lead-name">{l.name || '-'}</div><div className="lead-mail">{cap(l.title) || ''}</div></div></div></td>
              <td className="muted-cell">{l.company || '-'}</td>
              <td><Pill label={l.liStage} /></td>
              <td className="muted-cell">{l.lastContact || '-'}</td>
              <td className="muted-cell">{cap(l.seniority) || '-'}</td>
            </tr>
          )) : <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-3)', padding: 22 }}>No LinkedIn activity yet</td></tr>}</tbody>
        </table>
      </div></div>

      {sel && <LeadDetail lead={sel} onClose={() => setSel(null)} />}
    </section>
  );
}

/* ============ FOLLOW-UPS ============ */
export function FollowupsView({ s, range }: { s: Scraper; range: DateRange }) {
  const e = s.email, l = s.linkedin;
  const total = e.followups + l.followup; // total UNIQUE followed-up leads (count once per lead)
  const trend = denseTrend(s.trend, range);
  const [sel, setSel] = useState<Lead | null>(null);
  const recent = byRecent((s.leads || []).filter((x) => x.followupCount > 0 || x.liStage === 'Accepted')).slice(0, 8);

  const activityDefs: ActDef[] = [
    { key: 'both', label: 'Both', series: [{ key: 'emailFollowup', label: 'Email Follow-ups', color: C.email }, { key: 'liFollowup', label: 'LinkedIn Follow-ups', color: C.linkedin }] },
    { key: 'email', label: 'Email', series: [{ key: 'emailFollowup', label: 'Email Follow-ups', color: C.email }] },
    { key: 'linkedin', label: 'LinkedIn', series: [{ key: 'liFollowup', label: 'LinkedIn Follow-ups', color: C.linkedin }] },
  ];

  return (
    <section className="view">
      <div className="kpi-grid">
        <Kpi icon={<IcUsers />} val={money(s.totalLeads)} label="Total Leads Scraped" sub={range ? "all time · no scrape date" : undefined} />
        <Kpi icon={<IcRepeat />} val={money(total)} label="Follow-ups Sent" sub="leads" />
        <Kpi icon={<IcMail />} val={money(e.followups)} label="Email Follow-ups" sub="leads" />
        <Kpi icon={<IcLinkedin />} val={money(l.followup)} label="LinkedIn Follow-ups" />
        <Kpi icon={<IcEye />} val={money(e.opened)} label="Opens After Sends" />
      </div>

      <div className="row row-2">
        <div className="card">
          <div className="card-head"><div className="card-title">Follow-up Mix</div><div className="legend-row"><ChipEmail label="Email" /><ChipLi label="LinkedIn" /></div></div>
          <div className="card-desc">Followed-up leads by channel (counted once each)</div>
          <div className="donut-wrap">
            <Donut centerBig={money(total)} centerLabel="Leads" data={[
              { name: 'Email follow-ups', value: e.followups, color: C.email },
              { name: 'LinkedIn follow-ups', value: l.followup, color: C.linkedin },
            ]} />
            <LegendRows items={[
              { name: 'Email follow-ups', val: e.followups, pct: pct(e.followups, total || 1), color: C.email },
              { name: 'LinkedIn follow-ups', val: l.followup, pct: pct(l.followup, total || 1), color: C.linkedin },
            ]} />
          </div>
        </div>
        <div className="card">
          <div className="card-head"><div className="card-title">Sent vs Followed-up</div></div>
          <div className="card-desc">How many sends received a follow-up</div>
          <div className="cmp">
            <div className="cmp-row">
              <div className="cmp-top"><span>Email</span><span className="muted">{money(e.followups)} leads followed up</span></div>
              <div className="cmp-bars">
                <div className="cmp-line"><span className="cmp-tag">Sent</span><div className="cmp-track"><div className="cmp-fill" style={{ width: '100%', background: 'var(--email)', color: '#fff' }}>{money(e.sent)}</div></div></div>
                <div className="cmp-line"><span className="cmp-tag">Follow-up</span><div className="cmp-track"><div className="cmp-fill" style={{ width: `${Math.max(pct(e.followups, e.sent || 1), 4)}%`, background: 'var(--email)', color: '#fff' }}>{money(e.followups)}</div></div></div>
              </div>
            </div>
            <div className="cmp-row">
              <div className="cmp-top"><span>LinkedIn</span><span className="muted">{money(l.followup)} follow-ups sent</span></div>
              <div className="cmp-bars">
                <div className="cmp-line"><span className="cmp-tag">Sent</span><div className="cmp-track"><div className="cmp-fill" style={{ width: '100%', background: 'var(--linkedin)', color: '#fff' }}>{money(l.sent)}</div></div></div>
                <div className="cmp-line"><span className="cmp-tag">Follow-up</span><div className="cmp-track"><div className="cmp-fill" style={{ width: `${Math.max(pct(l.followup, l.sent || 1), 4)}%`, background: 'var(--linkedin)', color: '#fff' }}>{money(l.followup)}</div></div></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <ActivityCard title="Follow-up Activity" defs={activityDefs} trend={trend}
        desc="Day-to-day follow-ups — email dated by last_contacted, LinkedIn by Outreach Date. Toggle Both · Email · LinkedIn." />

      <div className="row"><div className="card card-scroll">
        <div className="card-head" style={{ marginBottom: 14 }}><div className="card-title">Recent Follow-ups</div><span className="card-desc" style={{ margin: 0 }}>Click a lead for full details</span></div>
        <table className="tbl">
          <thead><tr><th>Company</th><th>Channel</th><th>Follow-ups</th><th>Last Contact</th><th>Seniority</th></tr></thead>
          <tbody>{recent.length ? recent.map((l, i) => (
            <tr key={i} className="clickable" onClick={() => setSel(l)}>
              <td><div className="lead-co"><div className="lead-logo">{initials(l.company)}</div><div className="lead-name">{l.company || '-'}</div></div></td>
              <td><div className={`ch-ic ${l.channel === 'li' ? 'li' : 'email'}`}>{l.channel === 'li' ? <IcLinkedin /> : <IcMail />}</div></td>
              <td className="num muted-cell">{l.channel === 'li' ? (l.liStage === 'Accepted' || l.followupCount ? money(l.followupCount || 0) : '0') : money(l.followupCount)}</td>
              <td className="muted-cell">{l.lastContact || '-'}</td>
              <td className="muted-cell">{cap(l.seniority) || '-'}</td>
            </tr>
          )) : <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-3)', padding: 22 }}>No follow-ups yet</td></tr>}</tbody>
        </table>
      </div></div>

      {sel && <LeadDetail lead={sel} onClose={() => setSel(null)} />}
    </section>
  );
}

/* ============ COMPARE ============ */
export function CompareView({ d, range }: { d: DashboardData; range: DateRange }) {
  const a = d.scrapers.api, g = d.scrapers.gmap;
  // metric rows: [label, apiValue, gmapValue, unit]  (unit '' = count, '%' = rate)
  // Higher is better for every metric here → that side is the winner.
  const rows: [string, number, number, string][] = [
    [range ? 'Total Leads Scraped (all time)' : 'Total Leads Scraped', a.totalLeads, g.totalLeads, ''],
    ['Emails Sent', a.email.sent, g.email.sent, ''],
    ['Total Follow-ups', a.email.followups, g.email.followups, ''],
    ['Total Email Sends', a.email.totalSends, g.email.totalSends, ''],
    ['Email Delivered', a.email.delivered, g.email.delivered, ''],
    ['Email Delivery Rate', a.email.deliveryRate, g.email.deliveryRate, '%'],
    ['Email Open Rate', a.email.openRate, g.email.openRate, '%'],
    ['Email Reply Rate', a.email.replyRate, g.email.replyRate, '%'],
    ['LinkedIn Invites Sent', a.linkedin.sent, g.linkedin.sent, ''],
    ['LinkedIn Delivered', a.linkedin.delivered, g.linkedin.delivered, ''],
    ['LinkedIn Accepted', a.linkedin.accepted, g.linkedin.accepted, ''],
    ['LinkedIn Accept Rate', a.linkedin.acceptRate, g.linkedin.acceptRate, '%'],
    ['LinkedIn Follow-ups', a.linkedin.followup, g.linkedin.followup, ''],
  ];

  // gap between the two sources for a metric (how much more the leader has)
  const gapText = (av: number, gv: number, unit: string) => {
    if (av === gv) return '—';
    const dv = Math.abs(av - gv);
    if (unit === '%') return `${+dv.toFixed(1)} pts`;
    const rel = gv > 0 ? Math.round((dv / gv) * 100) : null;
    return `${money(dv)}${rel != null ? ` (${rel}%)` : ''}`;
  };
  const winner = (av: number, gv: number) => (av === gv ? { cls: 'tie', name: 'Tie' } : av > gv ? { cls: 'api', name: 'API Leads Finder' } : { cls: 'gmap', name: 'Google Map Leads' });

  return (
    <section className="view">
      <div className="row"><div className="card card-scroll">
        <div className="card-head" style={{ marginBottom: 22 }}><div className="card-title">Side-by-Side Comparison</div><div className="legend-row"><span className="chip" style={{ color: 'var(--emerald-deep)', background: 'var(--emerald-tint)' }}><span className="chip-dot" style={{ background: C.emerald }} />API Leads Finder</span><span className="chip" style={{ color: 'var(--electric)', background: 'var(--electric-tint)' }}><span className="chip-dot" style={{ background: C.electric }} />Google Map Leads</span></div></div>
        <table className="tbl cmp-tbl">
          <thead><tr><th>Metric</th><th className="ta-c">API Leads Finder</th><th className="ta-c">Google Map Leads</th><th className="ta-c">Difference</th><th className="ta-c">Winner</th></tr></thead>
          <tbody>{rows.map(([label, av, gv, unit]) => {
            const w = winner(av, gv);
            return (
              <tr key={label}>
                <td style={{ fontWeight: 600 }}>{label}</td>
                <td className="num ta-c">{money(av)}{unit}</td>
                <td className="num ta-c">{money(gv)}{unit}</td>
                <td className="ta-c"><span className="cmp-gap">{gapText(av, gv, unit)}</span></td>
                <td className="ta-c"><span className={`win ${w.cls}`}>{w.name}</span></td>
              </tr>
            );
          })}</tbody>
        </table>
      </div></div>

      <div className="row"><div className="card">
        <div className="card-head"><div className="card-title">Head-to-Head Rates</div><div className="legend-row"><span className="chip" style={{ color: 'var(--emerald-deep)', background: 'var(--emerald-tint)' }}><span className="chip-dot" style={{ background: C.emerald }} />API</span><span className="chip" style={{ color: 'var(--electric)', background: 'var(--electric-tint)' }}><span className="chip-dot" style={{ background: C.electric }} />Google Map</span></div></div>
        <div className="card-desc">Engagement-rate comparison across channels</div>
        <div className="trend-box"><CompareBars data={[
          { label: 'Email Open %', api: a.email.openRate, gmap: g.email.openRate },
          { label: 'Email Reply %', api: a.email.replyRate, gmap: g.email.replyRate },
          { label: 'LinkedIn Accept %', api: a.linkedin.acceptRate, gmap: g.linkedin.acceptRate },
        ]} /></div>
      </div></div>
    </section>
  );
}
