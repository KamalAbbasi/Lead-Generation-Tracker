// Presentational primitives shared across views (KPI, funnels, legend, table cells).
import { useEffect, type ReactNode } from 'react';
import { money, pct, initials, cap } from '@/lib/format';
import { IcMail, IcLinkedin, IcExternal } from './icons';
import type { Lead, WarmLead } from '@/lib/types';

export function Kpi({ icon, val, label, sub }: { icon: ReactNode; val: ReactNode; label: string; sub?: ReactNode }) {
  return (
    <div className="kpi">
      <div className="kpi-top"><div className="kpi-ic">{icon}</div></div>
      <div className="kpi-val num">{val}</div>
      <div className="kpi-label">
        {label}
        {sub != null && sub !== '' && <span className="kpi-sub"> · {sub}</span>}
      </div>
    </div>
  );
}

// value with a small "%" unit suffix
export function Pctv({ v }: { v: number }) {
  return <>{v}<span className="kpi-unit">%</span></>;
}

export interface FunnelStage { name: ReactNode; ev: number; evP: number; lv: number; lvP: number; en: string; ln: string }

export function DualFunnel({ stages }: { stages: FunnelStage[] }) {
  return (
    <div className="funnel">
      {stages.map((s, i) => (
        <div key={i}>
          <div className="fstage-top"><span className="fstage-name">{s.name}</span><span className="fstage-conv">{s.en} · {s.ln}</span></div>
          <div className="fbars">
            <div className="fbar-wrap"><div className="fbar-track"><div className="fbar email num" style={{ width: `${Math.max(s.evP, 5)}%` }}>{money(s.ev)}</div></div></div>
            <div className="fbar-wrap"><div className="fbar-track">{s.lvP > 0 && <div className="fbar li num" style={{ width: `${Math.max(s.lvP, 5)}%` }}>{money(s.lv)}</div>}</div></div>
          </div>
        </div>
      ))}
    </div>
  );
}

export interface VStage { name: string; val: number; pct: number }

export function VFunnel({ chan, stages }: { chan: 'email' | 'li' | 'warm'; stages: VStage[] }) {
  return (
    <div className="vfunnel">
      {stages.map((s, i) => (
        <div key={i}>
          <div className="vstage-top"><span className="vstage-name">{s.name}</span><span className="vstage-pct">{s.pct}%</span></div>
          <div className="vtrack"><div className={`vbar ${chan} num`} style={{ width: `${Math.max(s.pct, 4)}%` }}>{money(s.val)}</div></div>
        </div>
      ))}
    </div>
  );
}

export interface LegendItem { name: string; val: number; pct: number; color: string }

export function LegendRows({ items, footer }: { items: LegendItem[]; footer?: ReactNode }) {
  return (
    <div className="legend">
      {items.map((i, idx) => (
        <div key={idx}>
          <div className="leg-top"><span className="leg-dot" style={{ background: i.color }} /><span className="leg-name">{i.name}</span><span className="leg-val num">{money(i.val)}</span></div>
          <div className="leg-bar"><div className="leg-fill" style={{ width: `${Math.max(i.pct, 2)}%`, background: i.color }} /></div>
        </div>
      ))}
      {footer}
    </div>
  );
}

const STAGE_CLASS: Record<string, string> = {
  replied: 'replied', accepted: 'accepted', opened: 'opened', 'follow-up': 'followup', sent: 'sent',
};
export function Pill({ label }: { label: string }) {
  const cls = STAGE_CLASS[String(label || '').toLowerCase()] || 'sent';
  return <span className={`pill ${cls}`}>{label || '-'}</span>;
}

export function StatusPill({ status }: { status: string }) {
  if (!status) return <span style={{ color: 'var(--text-3)' }}>—</span>;
  const cls = status.toLowerCase() === 'qualified' ? 'qualified' : 'disqualified';
  return <span className={`pill ${cls}`}>{status}</span>;
}

export function ChannelIcon({ channel }: { channel: string }) {
  const isLi = channel === 'li';
  return <div className={`ch-ic ${isLi ? 'li' : 'email'}`}>{isLi ? <IcLinkedin /> : <IcMail />}</div>;
}

export function LeadLogo({ text }: { text: string }) {
  return <div className="lead-logo">{initials(text)}</div>;
}

// Full leads-table row (used by Leads Table + Overview recent activity)
export type LeadCol = 'contact' | 'email' | 'phone' | 'channel' | 'stage' | 'qualified' | 'country' | 'last' | 'seniority' | 'links';

export function LeadRow({ l, cols, onClick, highlight, onHighlightClear }: { l: Lead; cols: LeadCol[]; onClick?: () => void; highlight?: boolean; onHighlightClear?: () => void }) {
  const handleClick = highlight && onHighlightClear ? onHighlightClear : onClick;
  return (
    <tr className={[handleClick ? 'clickable' : '', highlight ? 'row-hl' : ''].filter(Boolean).join(' ') || undefined} onClick={handleClick}>
      <td>
        <div className="lead-co">
          <LeadLogo text={l.company} />
          <div><div className="lead-name">{l.company || '-'}</div><div className="lead-mail">{l.email || ''}</div></div>
        </div>
      </td>
      {cols.includes('contact') && <td><div className="lead-name" style={{ fontWeight: 500 }}>{l.name || '-'}</div><div className="lead-mail">{cap(l.title) || '-'}</div></td>}
      {cols.includes('email') && <td className="muted-cell">{l.email || '-'}</td>}
      {cols.includes('phone') && <td className="muted-cell">{l.phone || '-'}</td>}
      {cols.includes('channel') && <td><ChannelIcon channel={l.channel} /></td>}
      {cols.includes('stage') && <td><Pill label={l.stage} /></td>}
      {cols.includes('qualified') && <td><StatusPill status={l.status} /></td>}
      {cols.includes('country') && <td className="muted-cell">{l.country || '-'}</td>}
      {cols.includes('last') && <td className="muted-cell">{l.lastContact || '-'}</td>}
      {cols.includes('seniority') && <td className="muted-cell">{cap(l.seniority) || '-'}</td>}
      {cols.includes('links') && (
        <td>
          <div className="lead-links">
            {l.website ? (
              <a
                href={/^https?:\/\//i.test(l.website) ? l.website : `https://${l.website}`}
                target="_blank"
                rel="noopener noreferrer"
                className="lead-link-btn"
                title={l.website}
                onClick={(e) => e.stopPropagation()}
              >
                <IcExternal style={{ width: 14, height: 14 }} />
                <span>Website</span>
              </a>
            ) : null}
            {l.linkedinUrl ? (
              <a
                href={/^https?:\/\//i.test(l.linkedinUrl) ? l.linkedinUrl : `https://${l.linkedinUrl}`}
                target="_blank"
                rel="noopener noreferrer"
                className="lead-link-btn lead-link-li"
                title={l.linkedinUrl}
                onClick={(e) => e.stopPropagation()}
              >
                <IcLinkedin style={{ width: 14, height: 14 }} />
                <span>LinkedIn</span>
              </a>
            ) : null}
            {!l.website && !l.linkedinUrl && <span className="muted-cell">—</span>}
          </div>
        </td>
      )}
    </tr>
  );
}

// ---- Lead detail modal (click a row in any Recent Activity / Leads table) ----
function MField({ label, children, full }: { label: string; children: ReactNode; full?: boolean }) {
  return (
    <div className={`modal-field${full ? ' full' : ''}`}>
      <div className="mf-label">{label}</div>
      <div className="mf-val">{children}</div>
    </div>
  );
}

export function LeadDetail({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', h);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = ''; };
  }, [onClose]);

  const l = lead;
  const chLabel = l.channel === 'li' ? 'LinkedIn' : l.channel === 'email' ? 'Email' : 'Not contacted';
  const site = l.website ? (l.website.startsWith('http') ? l.website : `https://${l.website}`) : '';

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-head">
          <div className="modal-logo">{initials(l.company || l.name)}</div>
          <div className="modal-htext">
            <div className="modal-title">{l.company || l.name || 'Lead'}</div>
            <div className="modal-sub">{l.name || '—'}{l.title ? ` · ${cap(l.title)}` : ''}</div>
          </div>
          <button className="modal-close" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="modal-body">
          <div className="modal-badges">
            <span className={`chip ${l.channel === 'li' ? 'li' : 'email'}`}><span className="chip-dot" style={{ background: l.channel === 'li' ? '#2477D4' : '#EA4335' }} />{chLabel}</span>
            {l.emailStage !== '-' && <span className={`pill ${l.emailStage.toLowerCase()}`}>Email: {l.emailStage}</span>}
            {l.liStage !== '-' && <span className={`pill ${l.liStage.toLowerCase()}`}>LinkedIn: {l.liStage}</span>}
          </div>
          <div className="modal-grid">
            {l.email && <MField label="Email">{l.email}</MField>}
            {l.phone && <MField label="Phone">{l.phone}</MField>}
            {l.seniority && <MField label="Seniority">{cap(l.seniority)}</MField>}
            {l.industry && <MField label="Industry">{cap(l.industry)}</MField>}
            {l.country && <MField label="Country">{l.country}</MField>}
            {l.followupCount > 0 && <MField label="Follow-ups sent">{l.followupCount}</MField>}
            {l.emailDate && <MField label="Last email (last_contacted)">{l.emailDate}</MField>}
            {l.outreachDate && <MField label="LinkedIn outreach date">{l.outreachDate}</MField>}
            {site && <MField label="Website"><a href={site} target="_blank" rel="noreferrer">{l.website} <IcExternal style={{ width: 12, height: 12, verticalAlign: -1 }} /></a></MField>}
            {l.linkedinUrl && <MField label="LinkedIn"><a href={l.linkedinUrl.startsWith('http') ? l.linkedinUrl : `https://${l.linkedinUrl}`} target="_blank" rel="noreferrer">View profile <IcExternal style={{ width: 12, height: 12, verticalAlign: -1 }} /></a></MField>}
            {l.firstMessage && <div className="modal-field full"><div className="mf-label">First message</div><div className="mf-val msg">{l.firstMessage}</div></div>}
            {l.followupMessage && <div className="modal-field full"><div className="mf-label">Follow-up message</div><div className="mf-val msg">{l.followupMessage}</div></div>}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---- Warm lead detail modal (click an Interested lead in Outcomes → Hot Leads) ----
export function WarmLeadDetail({ lead, onClose }: { lead: WarmLead; onClose: () => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', h);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = ''; };
  }, [onClose]);

  const l = lead;
  const link = l.link ? (l.link.startsWith('http') ? l.link : `https://${l.link}`) : '';
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-head">
          <div className="modal-logo">{initials(l.business || l.name)}</div>
          <div className="modal-htext">
            <div className="modal-title">{l.business || l.name || 'Lead'}</div>
            <div className="modal-sub">{l.name || '—'}{l.cityState ? ` · ${l.cityState}` : ''}</div>
          </div>
          <button className="modal-close" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="modal-body">
          <div className="modal-badges">
            {l.leadStatus && <span className="pill accepted">{l.leadStatus}</span>}
            {l.qualification && <span className="pill sent">Qualification: {l.qualification}</span>}
            {l.active && <span className="pill opened">Responded via {l.active}</span>}
          </div>
          <div className="modal-grid">
            {l.email && <MField label="Email">{l.emails.length > 1 ? l.emails.join(', ') : l.email}</MField>}
            {l.phone && <MField label="Phone">{l.phones.length > 1 ? l.phones.join(', ') : l.phone}</MField>}
            {l.country && <MField label="Country">{l.country}</MField>}
            {l.source && <MField label="Source">{l.source}</MField>}
            {l.service && <MField label="Service requested" full>{l.service}</MField>}
            {l.emailSentStatus && <MField label="Email sent">{l.emailSentStatus}</MField>}
            {l.emailOpenStatus && <MField label="Email status">{l.emailOpenStatus}</MField>}
            {l.linkedin && <MField label="LinkedIn">{l.linkedin}</MField>}
            {l.linkedinStatus && <MField label="LinkedIn status" full>{l.linkedinStatus}</MField>}
            {l.followup && <MField label="Follow-up sent">Yes</MField>}
            {l.date && <MField label="Date">{l.date}</MField>}
            {link && <MField label="Informational link" full><a href={link} target="_blank" rel="noreferrer">{l.link} <IcExternal style={{ width: 12, height: 12, verticalAlign: -1 }} /></a></MField>}
            {l.details && <div className="modal-field full"><div className="mf-label">Details</div><div className="mf-val msg">{l.details}</div></div>}
          </div>
        </div>
      </div>
    </div>
  );
}

export function EmptyRow({ colSpan, text = 'No data yet' }: { colSpan: number; text?: string }) {
  return <tr><td colSpan={colSpan} style={{ textAlign: 'center', color: 'var(--text-3)', padding: 22 }}>{text}</td></tr>;
}

// windowed pager (1 … n-2 n-1 n) identical to the verified engine
export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  if (pages <= 1) return <div className="pager" />;
  const win: number[] = [];
  for (let p = 1; p <= pages; p++) if (p === 1 || p === pages || Math.abs(p - page) <= 2) win.push(p);
  const btns: ReactNode[] = [];
  btns.push(<button key="prev" disabled={page === 1} onClick={() => page > 1 && onPage(page - 1)}>‹</button>);
  let prev = 0;
  for (const p of win) {
    if (p - prev > 1) btns.push(<button key={`e${p}`} disabled className="ellipsis">…</button>);
    btns.push(<button key={p} className={p === page ? 'on' : ''} onClick={() => onPage(p)}>{p}</button>);
    prev = p;
  }
  btns.push(<button key="next" disabled={page === pages} onClick={() => page < pages && onPage(page + 1)}>›</button>);
  return <div className="pager">{btns}</div>;
}

export { money, pct };
