'use client';
// Warm mode analytical views — Overview, Sources, Outreach, Outcomes.
// All values come precomputed from the Warm data engine (Master Sheet).
import { useState } from 'react';
import type { WarmData, WarmLead, NameValue } from '@/lib/types';
import { money, pct, denseTrend, type DateRange } from '@/lib/format';
import { Kpi, VFunnel, LegendRows, WarmLeadDetail } from './primitives';
import { Donut, AreaTrend } from './charts';
import { IcUsers, IcCheck, IcSend, IcReply, IcChart, IcMail, IcEye, IcLinkedin, IcClock, IcRepeat } from './icons';

const PALETTE = ['#00C470', '#2477D4', '#7C5CFC', '#FFB547', '#EA4335', '#16E085', '#6FA8F0', '#9D82FF', '#FF8A65', '#26C6DA', '#EC407A', '#8D6E63'];
const STATUS_COLOR: Record<string, string> = {
  Intrested: '#00C470', 'Already Hired': '#7C5CFC', 'Not Interested': '#EA4335',
  "Don't have Budget": '#FFB547', 'Fake Lead': '#6B7280', Idle: '#2477D4',
};
const CHANNEL_COLOR: Record<string, string> = { Email: '#EA4335', LinkedIn: '#2477D4', Facebook: '#1877F2' };
const QUAL_COLOR: Record<string, string> = { Yes: '#00C470', Maybe: '#FFB547', No: '#EA4335' };

function BarList({ items, color }: { items: NameValue[]; color?: (name: string, i: number) => string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="barlist">
      {items.map((it, i) => (
        <div className="barlist-row" key={it.name}>
          <div className="barlist-top"><span className="barlist-name">{it.name}</span><span className="barlist-val num">{money(it.value)}</span></div>
          <div className="barlist-track"><div className="barlist-fill" style={{ width: `${Math.max((it.value / max) * 100, 2)}%`, background: color ? color(it.name, i) : PALETTE[i % PALETTE.length] }} /></div>
        </div>
      ))}
    </div>
  );
}

// Day-to-day timeline — Warm leads are dated by their acquisition date (carried
// down from the sheet's date-separator rows). Each section passes its OWN title
// + series so the chart reflects that section's feature, not a generic one.
interface WarmSeries { key: keyof import('@/lib/types').WarmTrendPoint; label: string; color: string }
function WarmTimeline({ w, range, title, desc, series }: { w: WarmData; range: DateRange; title: string; desc: string; series: WarmSeries[] }) {
  if (w.trend.length <= 1) return null;
  const trendData = denseTrend(w.trend, range);
  return (
    <div className="row"><div className="card">
      <div className="card-head">
        <div className="card-title">{title}</div>
        <div className="legend-row legend-center">
          {series.map((s) => (
            <span key={String(s.key)} className="chip" style={{ color: s.color, background: `color-mix(in srgb, ${s.color} 14%, transparent)` }}><span className="chip-dot" style={{ background: s.color }} />{s.label}</span>
          ))}
        </div>
      </div>
      <div className="card-desc">{desc}{w.dateRange ? ` · by lead date, ${w.dateRange.from} → ${w.dateRange.to}` : ''}</div>
      <div className="trend-box"><AreaTrend data={trendData} series={series} /></div>
    </div></div>
  );
}

// lead-status breakdown for a subset of leads (used by the per-channel pies)
function statusBreakdown(leads: WarmLead[]): { name: string; value: number; color: string }[] {
  const m: Record<string, number> = {};
  for (const l of leads) { const s = l.leadStatus || 'No status'; m[s] = (m[s] || 0) + 1; }
  return Object.entries(m)
    .map(([name, value]) => ({ name, value, color: STATUS_COLOR[name] || '#6B7280' }))
    .sort((a, b) => b.value - a.value);
}

/* ============ WARM OVERVIEW ============ */
export function WarmOverview({ w, range }: { w: WarmData; range: DateRange }) {
  const statusData = w.byStatus.map((s) => ({ name: s.name, value: s.value, color: STATUS_COLOR[s.name] || '#6B7280' }));
  const outcomesTotal = w.byStatus.reduce((a, b) => a + b.value, 0);
  const qualData = w.byQualification.map((s) => ({ name: s.name, value: s.value, color: QUAL_COLOR[s.name] || '#6B7280' }));
  return (
    <section className="view">
      <div className="kpi-grid">
        <Kpi icon={<IcUsers />} val={money(w.total)} label="Total Warm Leads" />
        <Kpi icon={<IcCheck />} val={money(w.qualified)} label="Qualified" sub={`${w.qualifiedRate}%`} />
        <Kpi icon={<IcSend />} val={money(w.contacted)} label="Email Sent" />
        <Kpi icon={<IcReply />} val={money(w.active)} label="Responses Received" sub={`${w.activeRate}%`} />
        <Kpi icon={<IcRepeat />} val={money(w.followups)} label="Follow-ups Sent" />
        <Kpi icon={<IcChart />} val={money(w.interested)} label="Interested" />
      </div>

      <div className="row row-2">
        <div className="card">
          <div className="card-head"><div className="card-title">Warm Funnel</div></div>
          <div className="card-desc">Lead → Qualified → Email Sent → Responses → Interested</div>
          <VFunnel chan="warm" stages={[
            { name: 'Total Leads', val: w.total, pct: 100 },
            { name: 'Qualified', val: w.qualified, pct: pct(w.qualified, w.total || 1) },
            { name: 'Email Sent', val: w.contacted, pct: pct(w.contacted, w.total || 1) },
            { name: 'Responses Received', val: w.active, pct: pct(w.active, w.total || 1) },
            { name: 'Interested', val: w.interested, pct: pct(w.interested, w.total || 1) },
          ]} />
        </div>
        <div className="card">
          <div className="card-head"><div className="card-title">Lead Status</div></div>
          <div className="card-desc">Outcomes of leads that have a status</div>
          <div className="donut-wrap">
            <Donut centerBig={money(outcomesTotal)} centerLabel="With status" data={statusData} />
            <LegendRows items={statusData.map((s) => ({ name: s.name, val: s.value, pct: pct(s.value, outcomesTotal || 1), color: s.color }))} />
          </div>
        </div>
      </div>

      <div className="row row-2">
        <div className="card">
          <div className="card-head"><div className="card-title">Leads by Source</div></div>
          <div className="card-desc">Where your warm leads come from</div>
          <BarList items={w.bySource.map((s) => ({ name: s.name, value: s.total }))} />
        </div>
        <div className="card">
          <div className="card-head"><div className="card-title">Leads by Country</div></div>
          <div className="card-desc">Geographic spread (top {Math.min(w.byCountry.length, 8)})</div>
          <BarList items={w.byCountry.slice(0, 8)} color={(n) => (n === 'Unknown' ? '#6B7280' : '#2477D4')} />
        </div>
      </div>

      <div className="row row-2">
        <div className="card">
          <div className="card-head"><div className="card-title">Top Services Requested</div></div>
          <div className="card-desc">What leads are asking for</div>
          <BarList items={w.byService.slice(0, 8)} color={() => '#7C5CFC'} />
        </div>
        <div className="card">
          <div className="card-head"><div className="card-title">Qualification</div></div>
          <div className="card-desc">Quality split of all warm leads</div>
          <div className="donut-wrap">
            <Donut centerBig={`${w.qualifiedRate}%`} centerLabel="Qualified" data={qualData} />
            <LegendRows items={qualData.map((s) => ({ name: s.name, val: s.value, pct: pct(s.value, w.total || 1), color: s.color }))} />
          </div>
        </div>
      </div>

      <WarmTimeline w={w} range={range} title="Warm Leads Over Time" desc="New warm leads, qualified & responses per day" series={[
        { key: 'leads', label: 'Leads', color: '#00C470' },
        { key: 'qualified', label: 'Qualified', color: '#2477D4' },
        { key: 'active', label: 'Responses', color: '#FF5E3A' },
      ]} />
    </section>
  );
}

/* ============ WARM SOURCES ============ */
export function WarmSources({ w, range }: { w: WarmData; range: DateRange }) {
  return (
    <section className="view">
      <div className="row row-2">
        <div className="card">
          <div className="card-head"><div className="card-title">Leads by Source</div></div>
          <div className="card-desc">Volume per platform</div>
          <BarList items={w.bySource.map((s) => ({ name: s.name, value: s.total }))} />
        </div>
        <div className="card">
          <div className="card-head"><div className="card-title">Responses by Source</div></div>
          <div className="card-desc">Which platform actually converts to responses</div>
          <BarList items={w.bySource.map((s) => ({ name: s.name, value: s.active }))} color={() => '#00C470'} />
        </div>
      </div>

      <WarmTimeline w={w} range={range} title="Lead Volume Over Time" desc="New leads acquired & qualified per day" series={[
        { key: 'leads', label: 'Leads', color: '#00C470' },
        { key: 'qualified', label: 'Qualified', color: '#2477D4' },
      ]} />

      <div className="row"><div className="card card-scroll">
        <div className="card-head" style={{ marginBottom: 14 }}><div className="card-title">Source Performance</div></div>
        <table className="tbl">
          <thead><tr><th>Source</th><th>Leads</th><th>Qualified</th><th>Responses</th><th>Interested</th><th>Response Rate</th></tr></thead>
          <tbody>
            {w.bySource.map((s) => (
              <tr key={s.name}>
                <td style={{ fontWeight: 700 }}>{s.name}</td>
                <td className="num">{money(s.total)}</td>
                <td className="num muted-cell">{money(s.qualified)}</td>
                <td className="num">{money(s.active)}</td>
                <td className="num">{money(s.interested)}</td>
                <td className="num muted-cell">{pct(s.active, s.total || 1)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div></div>
    </section>
  );
}

/* ============ WARM OUTREACH ============ */
export function WarmOutreach({ w, range }: { w: WarmData; range: DateRange }) {
  const openData = w.byEmailOpen.map((s, i) => ({
    name: s.name, value: s.value,
    color: s.name === 'Opened' ? '#00C470' : s.name === 'Replied' ? '#16E085' : s.name === 'Bounced' ? '#EA4335' : s.name === 'Not Opened' ? '#6B7280' : PALETTE[(i + 3) % PALETTE.length],
  }));
  const openTotal = w.byEmailOpen.reduce((a, b) => a + b.value, 0);
  const eMax = w.emailSent || 1;
  // per-channel lead-status outcomes (the "narrow down" pies)
  const emailLeads = (w.leads || []).filter((l) => l.emailSent);
  const liLeads = (w.leads || []).filter((l) => l.linkedin === 'Only Note' || l.linkedin === 'Note & Mail');
  const emailOutcomes = statusBreakdown(emailLeads);
  const liOutcomes = statusBreakdown(liLeads);
  const emailOutTotal = emailOutcomes.reduce((a, b) => a + b.value, 0);
  const liOutTotal = liOutcomes.reduce((a, b) => a + b.value, 0);

  return (
    <section className="view">
      {/* Email KPIs — framed red band */}
      <div className="kpi-band email">
        <div className="kpi-band-label"><span className="dot" style={{ background: '#EA4335' }} />Email</div>
        <div className="kpi-grid">
          <Kpi icon={<IcMail />} val={money(w.emailSent)} label="Emails Sent" />
          <Kpi icon={<IcEye />} val={money(w.opened)} label="Opened" sub={`${pct(w.opened, eMax)}%`} />
          <Kpi icon={<IcReply />} val={money(w.replied)} label="Replied" />
          <Kpi icon={<IcClock />} val={money(w.bounced)} label="Bounced" />
          <Kpi icon={<IcRepeat />} val={money(w.followups)} label="Follow-ups Sent" />
        </div>
      </div>
      {/* LinkedIn KPIs — framed blue band */}
      <div className="kpi-band linkedin">
        <div className="kpi-band-label"><span className="dot" style={{ background: '#2477D4' }} />LinkedIn</div>
        <div className="kpi-grid">
          <Kpi icon={<IcLinkedin />} val={money(w.linkedinOutreach)} label="LinkedIn Outreach" />
          <Kpi icon={<IcCheck />} val={money(w.connected)} label="Connected" sub={`${pct(w.connected, w.linkedinOutreach || 1)}%`} />
        </div>
      </div>

      {/* Email row — 3 cards */}
      <div className="row row-3">
        <div className="card">
          <div className="card-head"><div className="card-title">Email Funnel</div></div>
          <div className="card-desc">Sent → Opened → Replied</div>
          <VFunnel chan="warm" stages={[
            { name: 'Sent', val: w.emailSent, pct: 100 },
            { name: 'Opened', val: w.opened, pct: pct(w.opened, eMax) },
            { name: 'Replied', val: w.replied, pct: pct(w.replied, eMax) },
          ]} />
        </div>
        <div className="card">
          <div className="card-head"><div className="card-title">Email Activity</div></div>
          <div className="card-desc">How your emails performed (opened, replied, bounced)</div>
          <div className="donut-wrap">
            <Donut centerBig={money(openTotal)} centerLabel="Tracked" data={openData} />
            <LegendRows items={openData.map((s) => ({ name: s.name, val: s.value, pct: pct(s.value, openTotal || 1), color: s.color }))} />
          </div>
        </div>
        <div className="card">
          <div className="card-head"><div className="card-title">Lead Status - Emailed</div></div>
          <div className="card-desc">Outcome of leads you emailed (may overlap LinkedIn)</div>
          <div className="donut-wrap">
            <Donut centerBig={money(emailOutTotal)} centerLabel="Emailed" data={emailOutcomes} />
            <LegendRows items={emailOutcomes.map((s) => ({ name: s.name, val: s.value, pct: pct(s.value, emailOutTotal || 1), color: s.color }))} />
          </div>
        </div>
      </div>

      {/* LinkedIn row — 3 cards */}
      <div className="row row-3">
        <div className="card">
          <div className="card-head"><div className="card-title">LinkedIn Funnel</div></div>
          <div className="card-desc">Outreach → Connected</div>
          <VFunnel chan="li" stages={[
            { name: 'Outreach Sent', val: w.linkedinOutreach, pct: 100 },
            { name: 'Connected', val: w.connected, pct: pct(w.connected, w.linkedinOutreach || 1) },
          ]} />
        </div>
        <div className="card">
          <div className="card-head"><div className="card-title">LinkedIn Connections</div></div>
          <div className="card-desc">Share of outreach that connected</div>
          <div className="donut-wrap">
            <Donut centerBig={`${pct(w.connected, w.linkedinOutreach || 1)}%`} centerLabel="Connected" data={[
              { name: 'Connected', value: w.connected, color: '#2477D4' },
              { name: 'Pending', value: Math.max(0, w.linkedinOutreach - w.connected), color: '#6B7280' },
            ]} />
            <LegendRows items={[
              { name: 'Connected', val: w.connected, pct: pct(w.connected, w.linkedinOutreach || 1), color: '#2477D4' },
              { name: 'Pending', val: Math.max(0, w.linkedinOutreach - w.connected), pct: pct(Math.max(0, w.linkedinOutreach - w.connected), w.linkedinOutreach || 1), color: '#6B7280' },
            ]} />
          </div>
        </div>
        <div className="card">
          <div className="card-head"><div className="card-title">Lead Status - LinkedIn</div></div>
          <div className="card-desc">Outcome of leads you DM'd (may overlap Email)</div>
          <div className="donut-wrap">
            <Donut centerBig={money(liOutTotal)} centerLabel="Reached" data={liOutcomes} />
            <LegendRows items={liOutcomes.map((s) => ({ name: s.name, val: s.value, pct: pct(s.value, liOutTotal || 1), color: s.color }))} />
          </div>
        </div>
      </div>

      <WarmTimeline w={w} range={range} title="Outreach Over Time" desc="Emails, LinkedIn outreach & follow-ups per day" series={[
        { key: 'emailSent', label: 'Emails', color: '#EA4335' },
        { key: 'linkedinOutreach', label: 'LinkedIn', color: '#2477D4' },
        { key: 'followups', label: 'Follow-ups', color: '#7C5CFC' },
      ]} />
    </section>
  );
}

function Tag({ text, color }: { text: string; color: string }) {
  return <span className="pill" style={{ color, background: `color-mix(in srgb, ${color} 15%, transparent)` }}>{text}</span>;
}

/* ============ WARM OUTCOMES ============ */
export function WarmOutcomes({ w, range }: { w: WarmData; range: DateRange }) {
  const statusData = w.byStatus.map((s) => ({ name: s.name, value: s.value, color: STATUS_COLOR[s.name] || '#6B7280' }));
  const statusTotal = w.byStatus.reduce((a, b) => a + b.value, 0);
  const channelData = w.byActiveChannel.map((s) => ({ name: s.name, value: s.value, color: CHANNEL_COLOR[s.name] || '#6B7280' }));
  const [sel, setSel] = useState<WarmLead | null>(null);
  // Hot Leads = ONLY the leads classified as Interested (newest first).
  const isIntr = (s: string) => { const t = s.trim().toLowerCase(); return t === 'intrested' || t === 'interested'; };
  const hot = (w.leads || [])
    .filter((l) => isIntr(l.leadStatus))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, 50);

  return (
    <section className="view">
      <div className="row row-2">
        <div className="card">
          <div className="card-head"><div className="card-title">Lead Status</div></div>
          <div className="card-desc">Where leads with an outcome ended up</div>
          <div className="donut-wrap">
            <Donut centerBig={money(statusTotal)} centerLabel="With status" data={statusData} />
            <LegendRows items={statusData.map((s) => ({ name: s.name, val: s.value, pct: pct(s.value, statusTotal || 1), color: s.color }))} />
          </div>
        </div>
        <div className="card">
          <div className="card-head"><div className="card-title">Responses by Channel</div></div>
          <div className="card-desc">How leads responded</div>
          <div className="donut-wrap">
            <Donut centerBig={money(w.active)} centerLabel="Responses" data={channelData} />
            <LegendRows items={channelData.map((s) => ({ name: s.name, val: s.value, pct: pct(s.value, w.active || 1), color: s.color }))} />
          </div>
        </div>
      </div>

      <div className="row"><div className="card card-scroll">
        <div className="card-head" style={{ marginBottom: 14 }}>
          <div className="card-title">Hot Leads</div>
          <span className="chip" style={{ color: 'var(--emerald-deep)', background: 'var(--emerald-tint)' }}>Interested · {hot.length}</span>
        </div>
        <table className="tbl">
          <thead><tr><th>Contact</th><th>Business</th><th>Source</th><th>Country</th><th>Service</th><th>Responded Via</th><th>Date</th></tr></thead>
          <tbody>
            {hot.length ? hot.map((l, i) => (
              <tr key={i} className="clickable" onClick={() => setSel(l)}>
                <td><div className="lead-name">{l.name || l.business || '-'}</div></td>
                <td className="muted-cell">{l.business || '-'}</td>
                <td className="muted-cell">{l.source || '-'}</td>
                <td className="muted-cell">{l.country}</td>
                <td className="muted-cell" style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.service || '-'}</td>
                <td>{l.active ? <Tag text={l.active} color={CHANNEL_COLOR[l.active] || '#6B7280'} /> : <span style={{ color: 'var(--text-3)' }}>—</span>}</td>
                <td className="muted-cell">{l.date || '-'}</td>
              </tr>
            )) : <tr><td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-3)', padding: 22 }}>No interested leads yet</td></tr>}
          </tbody>
        </table>
      </div></div>

      <WarmTimeline w={w} range={range} title="Outcomes Over Time" desc="Interested, responses & connections per day" series={[
        { key: 'interested', label: 'Interested', color: '#00C470' },
        { key: 'active', label: 'Responses', color: '#FFB547' },
        { key: 'connected', label: 'Connected', color: '#2477D4' },
      ]} />

      {sel && <WarmLeadDetail lead={sel} onClose={() => setSel(null)} />}
    </section>
  );
}
