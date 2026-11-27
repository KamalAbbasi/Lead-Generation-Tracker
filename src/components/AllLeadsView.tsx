'use client';
// Combined All Leads table — merges Warm (Master Sheet) + Cold (API Finder + GMap) leads.
// Filterable by pipeline type (All / Warm / Cold) and searchable.
import { useState, useMemo } from 'react';
import type { DashboardData } from '@/lib/types';
import { Pager } from './primitives';
import { IcSearch, IcExternal, IcLinkedin } from './icons';

type PipeFilter = 'all' | 'warm' | 'cold';

interface Row {
  type: 'warm' | 'cold';
  sno: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  source: string;
  status: string;
  link: string;
  linkedinUrl: string;
  date: string;
}

const PER_PAGE = 15;
const ensureHttp = (url: string) => /^https?:\/\//i.test(url) ? url : `https://${url}`;

export function AllLeadsView({ data }: { data: DashboardData }) {
  const [q, setQ] = useState('');
  const [pipe, setPipe] = useState<PipeFilter>('all');
  const [page, setPage] = useState(1);

  const allRows = useMemo<Row[]>(() => {
    const warm: Row[] = (data.warm.leads || []).map((l, i) => ({
      type: 'warm',
      sno: l.sno || String(i + 1),
      name: l.name || '',
      company: l.business || '',
      email: l.email || '',
      phone: l.phone || '',
      source: l.source || '-',
      status: l.leadStatus || '-',
      link: l.link || '',
      linkedinUrl: '',
      date: l.date || '',
    }));

    const cold: Row[] = [
      ...(data.scrapers.api.leads || []).map((l, i) => ({
        type: 'cold' as const,
        sno: String(i + 1),
        name: l.name || '',
        company: l.company || '',
        email: l.email || '',
        phone: l.phone || '',
        source: 'API Finder',
        status: l.stage || '-',
        link: l.website || '',
        linkedinUrl: l.linkedinUrl || '',
        date: l.lastContact || l.outreachDate || '',
      })),
      ...(data.scrapers.gmap.leads || []).map((l, i) => ({
        type: 'cold' as const,
        sno: String(i + 1),
        name: l.name || '',
        company: l.company || '',
        email: l.email || '',
        phone: l.phone || '',
        source: 'Google Map',
        status: l.stage || '-',
        link: l.website || '',
        linkedinUrl: l.linkedinUrl || '',
        date: l.lastContact || l.outreachDate || '',
      })),
    ];

    return [...warm, ...cold].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [data]);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return allRows.filter(r => {
      if (pipe !== 'all' && r.type !== pipe) return false;
      if (query && !`${r.name} ${r.company} ${r.email} ${r.phone}`.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [allRows, q, pipe]);

  const total = filtered.length;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const cur = Math.min(page, pages);
  const start = (cur - 1) * PER_PAGE;
  const pageRows = filtered.slice(start, start + PER_PAGE);

  const warmCount = allRows.filter(r => r.type === 'warm').length;
  const coldCount = allRows.filter(r => r.type === 'cold').length;

  return (
    <section className="view">
      <div className="filterbar">
        <div className="seg seg-sm">
          <button className={pipe === 'all' ? 'on' : ''} onClick={() => { setPipe('all'); setPage(1); }}>
            All Leads <span className="seg-count">{allRows.length}</span>
          </button>
          <button className={pipe === 'warm' ? 'on' : ''} onClick={() => { setPipe('warm'); setPage(1); }}>
            Warm <span className="seg-count">{warmCount}</span>
          </button>
          <button className={pipe === 'cold' ? 'on' : ''} onClick={() => { setPipe('cold'); setPage(1); }}>
            Cold <span className="seg-count">{coldCount}</span>
          </button>
        </div>
        <div className="search">
          <IcSearch />
          <input
            placeholder="Search name, company or email…"
            value={q}
            onChange={e => { setQ(e.target.value); setPage(1); }}
          />
        </div>
      </div>

      <div className="card card-scroll">
        <table className="tbl" style={{ minWidth: 920 }}>
          <thead>
            <tr>
              <th>Type</th>
              <th style={{ width: 72 }}>S. No.</th>
              <th>Contact</th>
              <th>Email</th>
              <th>Phone</th>
              <th>Source</th>
              <th>Status</th>
              <th>Links</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.length ? pageRows.map((r, i) => (
              <tr key={start + i}>
                <td>
                  <span className={`pill al-type-${r.type}`}>
                    {r.type === 'warm' ? 'Warm' : 'Cold'}
                  </span>
                </td>
                <td className="muted-cell num" style={{ fontWeight: 600 }}>{r.sno}</td>
                <td>
                  <div className="lead-name">{r.name || r.company || '-'}</div>
                  {r.name && r.company && <div className="lead-mail">{r.company}</div>}
                </td>
                <td className="muted-cell">{r.email || '-'}</td>
                <td className="muted-cell">{r.phone || '-'}</td>
                <td className="muted-cell">{r.source}</td>
                <td className="muted-cell">{r.status}</td>
                <td>
                  <div className="lead-links">
                    {r.link ? (
                      <a
                        href={ensureHttp(r.link)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="lead-link-btn"
                        title={r.link}
                      >
                        <IcExternal style={{ width: 13, height: 13 }} /><span>Link</span>
                      </a>
                    ) : null}
                    {r.linkedinUrl ? (
                      <a
                        href={ensureHttp(r.linkedinUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="lead-link-btn lead-link-li"
                        title={r.linkedinUrl}
                      >
                        <IcLinkedin style={{ width: 13, height: 13 }} /><span>LinkedIn</span>
                      </a>
                    ) : null}
                    {!r.link && !r.linkedinUrl && <span style={{ color: 'var(--text-3)' }}>—</span>}
                  </div>
                </td>
              </tr>
            )) : (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-3)', padding: 22 }}>
                  No leads match
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <div className="tbl-foot">
          <div className="info">
            {total
              ? <>Showing <b className="num">{start + 1}–{Math.min(start + PER_PAGE, total)}</b> of <b className="num">{total.toLocaleString()}</b> leads</>
              : 'No leads match'}
          </div>
          <Pager page={cur} pages={pages} onPage={setPage} />
        </div>
      </div>
    </section>
  );
}
