'use client';
// Warm Leads Table — searchable + multi-filter (Source · Lead Status ·
// Qualification · Country · Service · Active), paginated 10/page.
// Filter options come from the sheet's real dropdowns + observed values.
import { useState, useMemo, useRef, useEffect } from 'react';
import type { WarmData, WarmLead } from '@/lib/types';
import { Pager } from './primitives';
import { IcSearch, IcChevronDown, IcExternal, IcLinkedin } from './icons';

const PER_PAGE = 10;
const DATES = [
  { key: 'all', label: 'All time' },
  { key: '7', label: 'Last 7 days' },
  { key: '30', label: 'Last 30 days' },
  { key: '90', label: 'Last 90 days' },
];
const STATUS_COLOR: Record<string, string> = {
  Intrested: '#00C470', 'Already Hired': '#7C5CFC', 'Not Interested': '#EA4335',
  "Don't have Budget": '#FFB547', 'Fake Lead': '#6B7280', Idle: '#2477D4',
};
const CHANNEL_COLOR: Record<string, string> = { Email: '#EA4335', LinkedIn: '#2477D4', Facebook: '#1877F2' };

function useOutside<T extends HTMLElement>(onClose: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [onClose]);
  return ref;
}

function MultiDrop({ label, options, selected, onToggle }: {
  label: string; options: string[]; selected: Set<string>; onToggle: (k: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useOutside<HTMLDivElement>(() => setOpen(false));
  return (
    <div className={`fdrop${open ? ' open' : ''}`} ref={ref}>
      <button className="fdrop-btn" onClick={() => setOpen((o) => !o)}>
        {label}{selected.size > 0 && ` · ${selected.size}`}<IcChevronDown />
      </button>
      {open && (
        <div className="fdrop-menu" style={{ maxHeight: 280, overflowY: 'auto' }}>
          {options.map((o) => (
            <button key={o} className={`fdrop-opt${selected.has(o) ? ' on' : ''}`} onClick={() => onToggle(o)}>
              <span className="fdrop-box" />{o}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Tag({ text, color }: { text: string; color: string }) {
  return <span className="pill" style={{ color, background: `color-mix(in srgb, ${color} 15%, transparent)` }}>{text}</span>;
}

function DateDrop({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useOutside<HTMLDivElement>(() => setOpen(false));
  const current = DATES.find((d) => d.key === value)?.label || 'All time';
  return (
    <div className={`fdrop${open ? ' open' : ''}`} ref={ref} style={{ display: 'inline-block' }}>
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

function detectPlatform(url: string): { label: string; color: string; isLi: boolean } {
  const l = url.toLowerCase();
  if (l.includes('linkedin.com')) return { label: 'LinkedIn', color: '#2477D4', isLi: true };
  if (l.includes('facebook.com')) return { label: 'Facebook', color: '#1877F2', isLi: false };
  if (l.includes('instagram.com')) return { label: 'Instagram', color: '#E1306C', isLi: false };
  if (l.includes('twitter.com') || l.includes('x.com')) return { label: 'Twitter/X', color: '#1DA1F2', isLi: false };
  return { label: 'Website', color: '', isLi: false };
}

function parseLinks(raw: string | undefined): Array<{ url: string; label: string; color: string; isLi: boolean }> {
  if (!raw?.trim()) return [];
  const found: string[] = [];
  // 1. Extract any full http(s):// URLs — works regardless of separator (space, comma, newline)
  const httpRe = /https?:\/\/[^\s,;\n"'<>()\[\]{}]+/gi;
  let m: RegExpExecArray | null;
  while ((m = httpRe.exec(raw)) !== null) {
    found.push(m[0].replace(/[.,;]+$/, '')); // strip trailing punctuation
  }
  // 2. If nothing matched, fall back to splitting on whitespace/delimiters and
  //    keeping tokens that look like bare domains (contain a dot + TLD)
  if (found.length === 0) {
    found.push(
      ...raw
        .split(/[\s,;\n]+/)
        .map(s => s.trim())
        .filter(s => s.length > 4 && /[a-z0-9]\.[a-z]{2,}/i.test(s)),
    );
  }
  return [...new Set(found)].map(url => {
    const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    return { url: normalized, ...detectPlatform(normalized) };
  });
}

export function WarmLeadsView({ w, highlightSnos, onHighlightClear }: {
  w: WarmData;
  highlightSnos?: string[];
  onHighlightClear?: () => void;
}) {
  const [q, setQ] = useState('');
  const [fSource, setFSource] = useState<Set<string>>(new Set());
  const [fStatus, setFStatus] = useState<Set<string>>(new Set());
  const [fQual, setFQual] = useState<Set<string>>(new Set());
  const [fCountry, setFCountry] = useState<Set<string>>(new Set());
  const [fService, setFService] = useState<Set<string>>(new Set());
  const [fActive, setFActive] = useState<Set<string>>(new Set());
  const [fDt, setFDt] = useState('all');
  const [page, setPage] = useState(1);

  const toggle = (setter: React.Dispatch<React.SetStateAction<Set<string>>>) => (k: string) => {
    setter((prev) => { const n = new Set(prev); n.has(k) ? n.delete(k) : n.add(k); return n; });
    setPage(1);
  };

  const countries = useMemo(() => w.byCountry.map((c) => c.name), [w.byCountry]);
  const services = useMemo(() => w.byService.map((s) => s.name), [w.byService]);

  // When highlightSnos changes, clear filters and navigate to the page containing the lead
  useEffect(() => {
    if (!highlightSnos?.length) return;
    setQ('');
    setFSource(new Set());
    setFStatus(new Set());
    setFQual(new Set());
    setFCountry(new Set());
    setFService(new Set());
    setFActive(new Set());
    setFDt('all');
    const allSorted = [...(w.leads || [])].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const firstIdx = allSorted.findIndex(l => highlightSnos.includes(l.sno));
    if (firstIdx >= 0) setPage(Math.ceil((firstIdx + 1) / PER_PAGE));
    const timer = setTimeout(() => {
      const sno = highlightSnos.find(s => allSorted.some(l => l.sno === s));
      if (!sno) return;
      try {
        document.querySelector(`tr[data-sno="${sno}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch { /* ignore */ }
    }, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightSnos]);

  const rows = useMemo(() => {
    const query = q.trim().toLowerCase();
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    const todayMid = t0.getTime();
    return (w.leads || []).filter((l) => {
      if (fSource.size && !fSource.has(l.source)) return false;
      if (fStatus.size && !fStatus.has(l.leadStatus)) return false;
      if (fQual.size && !fQual.has(l.qualification)) return false;
      if (fCountry.size && !fCountry.has(l.country)) return false;
      if (fService.size && !fService.has(l.service)) return false;
      if (fActive.size && !fActive.has(l.active)) return false;
      if (fDt !== 'all') {
        if (!l.date) return false;
        const dd = new Date(l.date + 'T00:00:00');
        if ((todayMid - dd.getTime()) / 86400000 > +fDt) return false;
      }
      if (query && !(`${l.name} ${l.business} ${l.email} ${l.phone}`.toLowerCase().includes(query))) return false;
      return true;
    }).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [w.leads, q, fSource, fStatus, fQual, fCountry, fService, fActive, fDt]);

  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const cur = Math.min(page, pages);
  const start = (cur - 1) * PER_PAGE;
  const pageRows = rows.slice(start, start + PER_PAGE);

  const multi = (arr: string[]) => (arr.length > 1 ? ` +${arr.length - 1}` : '');

  return (
    <section className="view">
      <div className="filterbar">
        <div className="search">
          <IcSearch />
          <input placeholder="Search name, business, email or phone…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        </div>
        <MultiDrop label="Source" options={w.options.source} selected={fSource} onToggle={toggle(setFSource)} />
        <MultiDrop label="Status" options={w.options.leadStatus} selected={fStatus} onToggle={toggle(setFStatus)} />
        <MultiDrop label="Qualified" options={w.options.qualification} selected={fQual} onToggle={toggle(setFQual)} />
        <MultiDrop label="Active" options={w.options.activeLeads} selected={fActive} onToggle={toggle(setFActive)} />
        <MultiDrop label="Country" options={countries} selected={fCountry} onToggle={toggle(setFCountry)} />
        <MultiDrop label="Service" options={services} selected={fService} onToggle={toggle(setFService)} />
        <DateDrop value={fDt} onChange={(v) => { setFDt(v); setPage(1); }} />
      </div>

      <div className="card card-scroll">
        <table className="tbl" style={{ minWidth: 1060 }}>
          <thead>
            <tr>
              <th style={{ width: 68 }}>S. No.</th>
              <th>Date</th><th>Contact</th><th>Email</th><th>Phone</th><th>Country</th><th>Source</th>
              <th>Service</th><th>Qualified</th><th>Active</th><th>Lead Status</th><th>Follow-up</th><th>Link</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.length ? pageRows.map((l: WarmLead, i) => (
              <tr
                key={start + i}
                data-sno={l.sno || ''}
                className={highlightSnos?.includes(l.sno) ? 'row-hl' : ''}
                onClick={highlightSnos?.includes(l.sno) ? () => onHighlightClear?.() : undefined}
                style={highlightSnos?.includes(l.sno) ? { cursor: 'pointer' } : undefined}
              >
                <td className="muted-cell num" style={{ fontWeight: 600 }}>{l.sno || '—'}</td>
                <td className="muted-cell" style={{ whiteSpace: 'nowrap' }}>{l.date || '-'}</td>
                <td><div className="lead-name">{l.name || l.business || '-'}</div><div className="lead-mail">{l.business || ''}</div></td>
                <td className="muted-cell">{l.email || '-'}{multi(l.emails)}</td>
                <td className="muted-cell">{l.phone || '-'}{multi(l.phones)}</td>
                <td className="muted-cell">{l.country}</td>
                <td className="muted-cell">{l.source || '-'}</td>
                <td className="muted-cell">{l.service || '-'}</td>
                <td>{l.qualification ? <Tag text={l.qualification} color={l.qualification === 'Yes' ? '#00935A' : l.qualification === 'Maybe' ? '#B8801F' : '#6B7280'} /> : <span style={{ color: 'var(--text-3)' }}>—</span>}</td>
                <td>{l.active ? <Tag text={l.active} color={CHANNEL_COLOR[l.active] || '#6B7280'} /> : <span style={{ color: 'var(--text-3)' }}>—</span>}</td>
                <td>{l.leadStatus ? <Tag text={l.leadStatus} color={STATUS_COLOR[l.leadStatus] || '#6B7280'} /> : <span style={{ color: 'var(--text-3)' }}>—</span>}</td>
                <td className="muted-cell">{l.followup ? 'Yes' : '—'}</td>
                <td>
                  {(() => {
                    const links = parseLinks(l.link);
                    if (!links.length) return <span style={{ color: 'var(--text-3)' }}>—</span>;
                    return (
                      <div className="lead-links">
                        {links.map((lnk, j) => (
                          <a
                            key={j}
                            href={lnk.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`lead-link-btn${lnk.isLi ? ' lead-link-li' : ''}`}
                            style={lnk.color && !lnk.isLi ? { color: lnk.color, background: `color-mix(in srgb, ${lnk.color} 15%, transparent)`, borderColor: `color-mix(in srgb, ${lnk.color} 30%, transparent)` } : undefined}
                            title={lnk.url}
                            onClick={(e) => e.stopPropagation()}
                          >
                            {lnk.isLi
                              ? <IcLinkedin style={{ width: 13, height: 13 }} />
                              : <IcExternal style={{ width: 13, height: 13 }} />}
                            <span>{lnk.label}</span>
                          </a>
                        ))}
                      </div>
                    );
                  })()}
                </td>
              </tr>
            )) : <tr><td colSpan={13} style={{ textAlign: 'center', color: 'var(--text-3)', padding: 22 }}>No leads match these filters</td></tr>}
          </tbody>
        </table>
        <div className="tbl-foot">
          <div className="info">
            {total ? <>Showing <b className="num">{start + 1}–{Math.min(start + PER_PAGE, total)}</b> of <b className="num">{total.toLocaleString()}</b> warm leads</> : 'No leads match these filters'}
          </div>
          <Pager page={cur} pages={pages} onPage={setPage} />
        </div>
      </div>
    </section>
  );
}
