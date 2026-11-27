'use client';
// Leads Table — global across both scrapers, with a scraper filter
// (All / API Leads Finder / Google Map Leads) plus search, channel, stage,
// qualified and date filters. Paginated 10/page. Columns adapt to the selection.
import { useState, useMemo, useRef, useEffect } from 'react';
import type { DashboardData, Lead } from '@/lib/types';
import { LeadRow, Pager, type LeadCol } from './primitives';
import { IcSearch, IcChevronDown } from './icons';

const PER_PAGE = 10;

const CHANNELS = [
  { key: 'email', label: 'Email' },
  { key: 'li', label: 'LinkedIn' },
  { key: '-', label: 'Not contacted' },
];
const STAGES = [
  { key: 'sent', label: 'Sent' },
  { key: 'opened', label: 'Opened' },
  { key: 'replied', label: 'Replied' },
  { key: 'accepted', label: 'Accepted' },
];
const DATES = [
  { key: 'all', label: 'All time' },
  { key: '7', label: 'Last 7 days' },
  { key: '30', label: 'Last 30 days' },
  { key: '90', label: 'Last 90 days' },
];
const SCRAPERS = [
  { key: 'all', label: 'All leads' },
  { key: 'api', label: 'API Leads Finder' },
  { key: 'gmap', label: 'Google Map Leads' },
] as const;
type ScraperSel = (typeof SCRAPERS)[number]['key'];

function useOutside<T extends HTMLElement>(onClose: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [onClose]);
  return ref;
}

function MultiDrop({ group, label, options, selected, onToggle }: {
  group: string; label: string; options: { key: string; label: string }[];
  selected: Set<string>; onToggle: (k: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useOutside<HTMLDivElement>(() => setOpen(false));
  const count = selected.size;
  return (
    <div className={`fdrop${open ? ' open' : ''}`} data-group={group} ref={ref}>
      <button className="fdrop-btn" onClick={() => setOpen((o) => !o)}>
        {label}{count > 0 && ` · ${count}`}<IcChevronDown />
      </button>
      {open && (
        <div className="fdrop-menu">
          {options.map((o) => (
            <button key={o.key} className={`fdrop-opt${selected.has(o.key) ? ' on' : ''}`} onClick={() => onToggle(o.key)}>
              <span className="fdrop-box" />{o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function LeadsView({ data, highlightEmails, onHighlightClear }: {
  data: DashboardData;
  highlightEmails?: string[];
  onHighlightClear?: () => void;
}) {
  const [scr, setScr] = useState<ScraperSel>('all');
  const [q, setQ] = useState('');
  const [fCh, setFCh] = useState<Set<string>>(new Set());
  const [fSt, setFSt] = useState<Set<string>>(new Set());
  const [fQual, setFQual] = useState<Set<string>>(new Set());
  const [fDt, setFDt] = useState('all');
  const [page, setPage] = useState(1);

  const toggle = (setter: React.Dispatch<React.SetStateAction<Set<string>>>) => (k: string) => {
    setter((prev) => { const n = new Set(prev); n.has(k) ? n.delete(k) : n.add(k); return n; });
    setPage(1);
  };

  // When highlightEmails changes, clear filters and jump to the page containing the first match
  useEffect(() => {
    if (!highlightEmails?.length) return;
    const allLeads = [...(data.scrapers.api.leads || []), ...(data.scrapers.gmap.leads || [])];
    const firstIdx = allLeads.findIndex(l => highlightEmails.includes(l.email));
    if (firstIdx === -1) return;
    setScr('all');
    setQ('');
    setFCh(new Set());
    setFSt(new Set());
    setFQual(new Set());
    setFDt('all');
    setPage(Math.floor(firstIdx / PER_PAGE) + 1);
    setTimeout(() => {
      const el = document.querySelector('.row-hl');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightEmails]);

  // which scrapers are in view → drives which extra columns show
  const showApi = scr === 'all' || scr === 'api';
  const showGmap = scr === 'all' || scr === 'gmap';
  const showCountry = showApi && data.scrapers.api.hasCountry;
  const showQual = showGmap && data.scrapers.gmap.hasQualification;

  const pool: Lead[] = useMemo(() => {
    const a = showApi ? data.scrapers.api.leads || [] : [];
    const g = showGmap ? data.scrapers.gmap.leads || [] : [];
    return [...a, ...g];
  }, [data, showApi, showGmap]);

  const rows = useMemo(() => {
    const query = q.trim().toLowerCase();
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    const todayMid = t0.getTime();
    return pool.filter((l) => {
      if (fCh.size && !fCh.has(l.channel)) return false;
      if (fSt.size && !fSt.has(String(l.stage).toLowerCase())) return false;
      if (showQual && fQual.size && !fQual.has(l.status)) return false;
      if (fDt !== 'all') {
        if (!l.lastContact) return false;
        const dd = new Date(l.lastContact + 'T00:00:00');
        if ((todayMid - dd.getTime()) / 86400000 > +fDt) return false; // last N calendar days from today
      }
      if (query && !(`${l.company} ${l.name} ${l.email}`.toLowerCase().includes(query))) return false;
      return true;
    });
  }, [pool, q, fCh, fSt, fQual, fDt, showQual]);

  const cols: LeadCol[] = ['contact', 'email', 'phone', 'channel', 'stage'];
  if (showQual) cols.push('qualified');
  if (showCountry) cols.push('country');
  cols.push('last', 'seniority', 'links');

  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const cur = Math.min(page, pages);
  const start = (cur - 1) * PER_PAGE;
  const pageRows = rows.slice(start, start + PER_PAGE);

  return (
    <section className="view">
      <div className="filterbar">
        <div className="seg seg-sm">
          {SCRAPERS.map((sc) => (
            <button key={sc.key} className={scr === sc.key ? 'on' : ''} onClick={() => { setScr(sc.key); setPage(1); }}>{sc.label}</button>
          ))}
        </div>
        <div className="search">
          <IcSearch />
          <input placeholder="Search company, contact or email…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        </div>
        <MultiDrop group="channel" label="Channel" options={CHANNELS} selected={fCh} onToggle={toggle(setFCh)} />
        <MultiDrop group="stage" label="Stage" options={STAGES} selected={fSt} onToggle={toggle(setFSt)} />
        {showQual && (
          <MultiDrop group="qual" label="Qualified" options={[{ key: 'Qualified', label: 'Qualified' }, { key: 'Disqualified', label: 'Disqualified' }]} selected={fQual} onToggle={toggle(setFQual)} />
        )}
        <div className="fdrop" data-group="date">
          <DateDrop value={fDt} onChange={(v) => { setFDt(v); setPage(1); }} />
        </div>
      </div>

      <div className="card card-scroll">
        <table className="tbl">
          <thead>
            <tr>
              <th>Company</th><th>Contact</th><th>Email</th><th>Phone</th><th>Channel</th><th>Stage</th>
              {showQual && <th>Qualified</th>}
              {showCountry && <th>Country</th>}
              <th>Last Contact</th><th>Seniority</th><th>Links</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.length ? pageRows.map((l, i) => (
              <LeadRow key={start + i} l={l} cols={cols} highlight={!!(highlightEmails?.includes(l.email))} onHighlightClear={onHighlightClear} />
            )) : <tr><td colSpan={cols.length + 1} style={{ textAlign: 'center', color: 'var(--text-3)', padding: 22 }}>No leads match these filters</td></tr>}
          </tbody>
        </table>
        <div className="tbl-foot">
          <div className="info">
            {total ? <>Showing <b className="num">{start + 1}–{Math.min(start + PER_PAGE, total)}</b> of <b className="num">{total.toLocaleString()}</b> leads</> : 'No leads match these filters'}
          </div>
          <Pager page={cur} pages={pages} onPage={setPage} />
        </div>
      </div>
    </section>
  );
}

function DateDrop({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useOutside<HTMLDivElement>(() => setOpen(false));
  const current = DATES.find((d) => d.key === value)?.label || 'All time';
  return (
    <div className={`fdrop${open ? ' open' : ''}`} data-group="date" ref={ref} style={{ display: 'inline-block' }}>
      <button className="fdrop-btn" onClick={() => setOpen((o) => !o)}>{current}<IcChevronDown /></button>
      {open && (
        <div className="fdrop-menu">
          {DATES.map((d) => (
            <button key={d.key} className={`fdrop-opt${value === d.key ? ' on' : ''}`} onClick={() => { onChange(d.key); setOpen(false); }}>
              <span className="fdrop-box" />{d.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
