'use client';
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import type { DashboardData } from '@/lib/types';
import { OverviewView, EmailView, LinkedinView, FollowupsView, CompareView } from './views';
import { LeadsView } from './LeadsView';
import { WarmOverview, WarmSources, WarmOutreach, WarmOutcomes } from './WarmViews';
import { WarmLeadsView } from './WarmLeadsView';
import { RangePicker } from './RangePicker';
import type { DateRange } from '@/lib/format';
import { IcGrid, IcMail, IcLinkedin, IcTrend, IcRows, IcCompare, IcSun, IcMoon, IcDatabase, IcMapPin, IcChevronRight, IcLogout, IcSend, IcChart, IcSnow, IcFlame, IcSidebar, IcRefresh, IcUsers, IcLock } from './icons';
import { LogoMark } from './Logo';
import { NotificationBell } from './NotificationBell';
import type { Notification, DataSnapshot } from '@/lib/notifications';
import { loadNotifications, saveNotifications, getReadTs, markRead, makeSnapshot, diffSnapshots, saveSnapshot, loadSnapshot, deduplicateNotifs, loadMaxWarmSno, saveMaxWarmSno } from '@/lib/notifications';

type Scraper = 'api' | 'gmap';
type SubView = 'email' | 'linkedin' | 'followups';
type Nav = 'overview' | 'compare' | 'leads' | `${Scraper}:${SubView}`;
type WarmNav = 'overview' | 'sources' | 'outreach' | 'outcomes' | 'leads';

const SCRAPER_NAME: Record<Scraper, string> = { api: 'API Leads Finder', gmap: 'Google Map Leads' };
const SUBS: { key: SubView; label: string; Icon: (p: object) => React.ReactElement }[] = [
  { key: 'email', label: 'Email', Icon: IcMail },
  { key: 'linkedin', label: 'LinkedIn', Icon: IcLinkedin },
  { key: 'followups', label: 'Follow-ups', Icon: IcTrend },
];
const WARM_NAV: { key: WarmNav; label: string; Icon: (p: object) => React.ReactElement }[] = [
  { key: 'overview', label: 'Overview', Icon: IcGrid },
  { key: 'sources', label: 'Sources', Icon: IcDatabase },
  { key: 'outreach', label: 'Outreach', Icon: IcSend },
  { key: 'outcomes', label: 'Outcomes', Icon: IcChart },
  { key: 'leads', label: 'Warm Leads', Icon: IcRows },
];
const WARM_TITLE: Record<WarmNav, [string, string]> = {
  overview: ['Warm Overview', 'Inbound & marketplace leads'],
  sources: ['Sources', 'Where your warm leads come from'],
  outreach: ['Outreach', 'Contact effort on warm leads'],
  outcomes: ['Outcomes', 'Lead status & active leads'],
  leads: ['Warm Leads', 'All warm leads · Master Sheet'],
};

interface CurrentUser {
  id: number; username: string; firstName: string; lastName: string;
  jobRole: string; isAdmin: boolean; permissions: string[]; photoPath: string | null;
}

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [nav, setNav] = useState<Nav>('overview');
  const [warmNav, setWarmNav] = useState<WarmNav>('overview');
  const [open, setOpen] = useState<Record<Scraper, boolean>>({ api: true, gmap: true });
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  // Warm is the landing pipeline — it opens on Warm Leads by default.
  const [pipe, setPipe] = useState<'cold' | 'warm'>('warm');
  const [range, setRange] = useState<DateRange>(null);
  const [rangeLabel, setRangeLabel] = useState('All time');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [ago, setAgo] = useState(0);
  const lastFetch = useRef<number>(0);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [readTs, setReadTs] = useState(0);
  // Only show notifications for the active pipeline (warm or cold)
  const pipeNotifications = useMemo(
    () => notifications.filter(n => n.pipeline === pipe),
    [notifications, pipe],
  );
  const unreadCount = useMemo(
    () => pipeNotifications.filter(n => n.ts > readTs).length,
    [pipeNotifications, readTs],
  );
  const prevSnapshotRef = useRef<DataSnapshot | null>(null);
  // Tracks the highest warm lead S.No. seen — used for reliable new-lead detection.
  // Survives snapshot resets and version bumps; backed by localStorage (er-warm-max).
  const maxWarmSnoRef = useRef<number>(0);
  const [highlightSnos, setHighlightSnos] = useState<string[]>([]);
  const [highlightPipe, setHighlightPipe] = useState<'cold' | 'warm'>('warm');
  // Load persisted notifications after mount (localStorage unavailable during SSR)
  useEffect(() => {
    try {
      setNotifications(loadNotifications());
      setReadTs(getReadTs());
      prevSnapshotRef.current = loadSnapshot();
      maxWarmSnoRef.current = loadMaxWarmSno();
    } catch { /* ignore */ }
  }, []);

  // Refresh current user on window focus so sidebar reflects profile edits made on other pages
  useEffect(() => {
    const refresh = () =>
      fetch('/api/auth/me').then(r => r.ok ? r.json() : null).then(u => { if (u) setCurrentUser(u); }).catch(() => {});
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);

  // Close user menu when clicking outside
  useEffect(() => {
    if (!userMenuOpen) return;
    const handler = (e: MouseEvent) => {
      const wrap = document.querySelector('.user-menu-wrap');
      if (wrap && !wrap.contains(e.target as Node)) setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [userMenuOpen]);

  // Read er-hl on mount — set by notifications page when a notification is clicked
  useEffect(() => {
    try {
      const raw = localStorage.getItem('er-hl');
      if (!raw) return;
      localStorage.removeItem('er-hl');
      const { snos, pipeline } = JSON.parse(raw) as { snos: string[]; pipeline?: 'cold' | 'warm' };
      if (!snos?.length) return;
      // Old notifications may lack the pipeline field — fall back to email detection:
      // if any sno contains '@' it is a cold lead email, otherwise it is a warm S.No.
      const detectedPipe: 'warm' | 'cold' = pipeline === 'warm' ? 'warm' : pipeline === 'cold' ? 'cold' : (snos.some(s => s.includes('@')) ? 'cold' : 'warm');
      if (detectedPipe === 'warm') { setPipe('warm'); setWarmNav('leads'); }
      else { setPipe('cold'); setNav('leads'); }
      setHighlightSnos(snos);
      setHighlightPipe(detectedPipe);
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = (document.documentElement.getAttribute('data-theme') as 'dark' | 'light') || 'dark';
    setTheme(t);
  }, []);
  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('er-theme', next); } catch { /* ignore */ }
      return next;
    });
  };

  const signOut = async () => {
    try { await fetch('/api/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
    window.location.href = '/login';
  };

  // Refetches whenever the date window changes — the API filters by the real
  // sheet dates, so KPIs and charts both reflect the selected range.
  const pull = useCallback(async () => {
    try {
      const qs = range ? `?from=${range.from}&to=${range.to}` : '';
      const r = await fetch(`/api/data${qs}`, { cache: 'no-store' });
      const d = await r.json();
      if (d.error) { setErr(d.error); return; }
      setData(d); setErr(null); lastFetch.current = Date.now(); setAgo(0);
    } catch { /* keep last good data */ }
  }, [range]);
  useEffect(() => {
    pull();
    const poll = setInterval(pull, 15000);
    const tick = setInterval(() => {
      if (lastFetch.current) setAgo(Math.max(0, Math.round((Date.now() - lastFetch.current) / 1000)));
    }, 1000);
    return () => { clearInterval(poll); clearInterval(tick); };
  }, [pull]);

  // Reset snapshot when the date range changes so we never diff across different windows
  useEffect(() => { prevSnapshotRef.current = null; }, [range]);

  // Detect changes between successive data fetches and emit notifications
  useEffect(() => {
    if (!data) return;

    const snap = makeSnapshot(data);
    const leads = data.warm.leads || [];
    const now = Date.now();

    // ---- New warm lead detection ----
    // Primary path: SNO-based (precise, works when "S. No." column is filled).
    // Fallback path: total-count comparison (always works, no S.No. required).
    const prevMaxSno = maxWarmSnoRef.current;
    const maxSno = leads.reduce((m, l) => {
      const n = parseInt(l.sno || '0', 10);
      return isNaN(n) ? m : Math.max(m, n);
    }, 0);
    const hasNumericSnos = maxSno > 0;

    const warmNewNotifs: Notification[] = [];

    if (hasNumericSnos) {
      // SNO path — detects individual new leads by serial number
      const newWarmLeads = leads.filter(l => {
        const n = parseInt(l.sno || '0', 10);
        if (isNaN(n) || n <= 0) return false;
        if (prevMaxSno > 0) return n > prevMaxSno;
        // First load: retroactively flag leads added in the last 48 hours
        if (!l.date) return false;
        const ageH = (now - new Date(l.date + 'T00:00:00').getTime()) / 3600000;
        return ageH <= 48;
      });
      if (newWarmLeads.length > 0) {
        const snos = newWarmLeads.map(l => l.sno).filter(Boolean) as string[];
        const names = newWarmLeads.map(l => l.name || l.business || (l.sno ? `S.No. ${l.sno}` : 'New lead')).filter(Boolean);
        const display = names.length === 1 ? names[0]
          : names.length <= 3 ? names.join(', ')
          : `${names.slice(0, 3).join(', ')} +${names.length - 3} more`;
        warmNewNotifs.push({
          id: `${now}-001`, ts: now, type: 'new_lead', pipeline: 'warm', snos,
          title: snos.length === 1 ? `New Lead Added: ${display}` : `${snos.length} New Leads Added`,
          body: display,
        });
      }
      maxWarmSnoRef.current = maxSno;
      saveMaxWarmSno(maxSno);
    } else {
      // Count fallback — fires when leads have no numeric S.No. values
      const prevTotal = prevSnapshotRef.current?.warmLeads ?? 0;
      if (prevTotal > 0 && leads.length > prevTotal) {
        const diff = leads.length - prevTotal;
        const newLeads = leads.slice(-diff);
        const names = newLeads.map(l => l.name || l.business).filter(Boolean).slice(0, 3);
        const display = names.length ? names.join(', ') : `${diff} new lead${diff > 1 ? 's' : ''}`;
        warmNewNotifs.push({
          id: `${now}-001`, ts: now, type: 'new_lead', pipeline: 'warm', snos: [],
          title: diff === 1 ? `New Lead Added: ${display}` : `${diff} New Leads Added`,
          body: display,
        });
      }
    }

    // ---- Snapshot diff for all other changes (status, replied, opened, cold leads, etc.) ----
    const prev = prevSnapshotRef.current;
    const diffNotifs = prev ? diffSnapshots(prev, snap, data) : [];

    const allNew = [...warmNewNotifs, ...diffNotifs];
    if (allNew.length > 0) {
      setNotifications(all => {
        const trulyNew = deduplicateNotifs(allNew, all);
        if (!trulyNew.length) return all;
        const updated = [...all, ...trulyNew].slice(-200);
        saveNotifications(updated);
        return updated;
      });
    }

    saveSnapshot(snap);
    prevSnapshotRef.current = snap;
  }, [data]);

  const handleMarkRead = useCallback(() => {
    markRead();
    setReadTs(Date.now());
  }, []);

  const handleNotifClick = useCallback((notif: Notification) => {
    if (!notif.snos?.length) return;
    // Fall back to email detection for old notifications without a pipeline field
    const detectedPipe: 'warm' | 'cold' = notif.pipeline === 'warm' ? 'warm' : notif.pipeline === 'cold' ? 'cold' : (notif.snos.some(s => s.includes('@')) ? 'cold' : 'warm');
    if (detectedPipe === 'warm') { setPipe('warm'); setWarmNav('leads'); }
    else { setPipe('cold'); setNav('leads'); }
    setHighlightSnos(notif.snos);
    setHighlightPipe(detectedPipe);
  }, []);

  // Manual refresh — same pull the 15s poller runs. Spins for at least a beat
  // even when the 8s server cache answers instantly, so the click always reads
  // as having done something.
  const manualRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    const started = Date.now();
    await pull();
    const left = 450 - (Date.now() - started);
    if (left > 0) await new Promise((r) => setTimeout(r, left));
    setRefreshing(false);
  }, [pull, refreshing]);

  // ----- page title / subtitle -----
  let title = 'Overview', sub = 'Combined performance · both scrapers';
  if (pipe === 'warm') {
    [title, sub] = WARM_TITLE[warmNav];
  } else if (nav === 'compare') { title = 'Scraper Comparison'; sub = 'API Leads Finder vs Google Map Leads'; }
  else if (nav === 'leads') { title = 'Leads Table'; sub = 'All leads · both scrapers'; }
  else if (nav !== 'overview') {
    const [sk, vk] = nav.split(':') as [Scraper, SubView];
    const name = SCRAPER_NAME[sk];
    if (vk === 'email') { title = 'Email Outreach'; sub = `${name} · Instantly`; }
    else if (vk === 'linkedin') { title = 'LinkedIn Outreach'; sub = `${name} · Co-work`; }
    else { title = 'Follow-ups'; sub = name; }
  }

  // Permission helpers — admins always have full access; non-admins checked against permissions array.
  // While currentUser is still loading (null) we default to restricted rather than open access,
  // so there is no flash of unrestricted content before the session response arrives.
  const hasWarm = currentUser?.isAdmin === true || (currentUser?.permissions ?? []).includes('warm');
  const hasCold = currentUser?.isAdmin === true || (currentUser?.permissions ?? []).includes('cold');

  // Shown when a user navigates to a data view they are not authorised to see.
  const AccessDenied = () => (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', gap: '1rem', textAlign: 'center' }}>
      <IcLock style={{ width: 48, height: 48, opacity: 0.4 }} />
      <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text)' }}>Access Denied</div>
      <div style={{ fontSize: '0.95rem', color: 'var(--text-2)', maxWidth: 360 }}>
        You don&rsquo;t have permission to view this data. Contact your administrator to request access.
      </div>
    </div>
  );

  if (!data) {
    return (
      <div className="loading-wrap">
        <div className="splash">
          <LogoMark size={62} className="splash-mark" />
          <div className="splash-name">East River</div>
          <div className="splash-sub">Lead Pulse</div>
          <div className="splash-status">
            {err ? <span className="splash-err">Couldn&rsquo;t reach the sheet — {err}</span>
                 : <><span className="dots"><i /><i /><i /></span> Connecting to your live Google Sheet…</>}
          </div>
        </div>
      </div>
    );
  }

  // ----- body -----
  let body: React.ReactNode;
  if (pipe === 'warm') {
    const w = data.warm;
    if (warmNav === 'leads' && !hasWarm) {
      body = <AccessDenied />;
    } else {
      body = warmNav === 'overview' ? <WarmOverview w={w} range={range} />
        : warmNav === 'sources' ? <WarmSources w={w} range={range} />
        : warmNav === 'outreach' ? <WarmOutreach w={w} range={range} />
        : warmNav === 'outcomes' ? <WarmOutcomes w={w} range={range} />
        : <WarmLeadsView w={w} highlightSnos={highlightPipe === 'warm' ? highlightSnos : []} onHighlightClear={() => setHighlightSnos([])} />;
    }
  } else if (nav === 'overview') body = <OverviewView d={data} range={range} />;
  else if (nav === 'compare') body = <CompareView d={data} range={range} />;
  else if (nav === 'leads') {
    body = hasCold
      ? <LeadsView data={data} highlightEmails={highlightPipe === 'cold' ? highlightSnos : []} onHighlightClear={() => setHighlightSnos([])} />
      : <AccessDenied />;
  } else {
    const [sk, vk] = nav.split(':') as [Scraper, SubView];
    if (!hasCold) {
      body = <AccessDenied />;
    } else {
      const s = data.scrapers[sk];
      body = vk === 'email' ? <EmailView s={s} range={range} />
        : vk === 'linkedin' ? <LinkedinView s={s} range={range} />
        : <FollowupsView s={s} range={range} />;
    }
  }

  const GroupIcon: Record<Scraper, (p: object) => React.ReactElement> = { api: IcDatabase, gmap: IcMapPin };

  return (
    <div className={`app${sidebarOpen ? '' : ' sidebar-hidden'}`}>
      <aside className="sidebar">
        <div className="brand">
          <LogoMark size={38} />
          <div><div className="brand-name">Lead Pulse</div><div className="brand-sub">East River</div></div>
        </div>

        {/* pipeline mode switch — always shown so users can reach stats for both pipelines */}
        <div className="pipe-switch">
          <button className={`warm${pipe === 'warm' ? ' on' : ''}`} onClick={() => setPipe('warm')}><IcFlame /> Warm</button>
          <button className={`cold${pipe === 'cold' ? ' on' : ''}`} onClick={() => setPipe('cold')}><IcSnow /> Cold</button>
        </div>

        {pipe === 'cold' ? (
          <>
            <div className="nav-label">Analytics</div>
            <button className={`nav-item${nav === 'overview' ? ' active' : ''}`} onClick={() => setNav('overview')}>
              <IcGrid /> Overview
            </button>
            {(['api', 'gmap'] as Scraper[]).map((sk) => {
              const GIcon = GroupIcon[sk];
              const isOpen = open[sk];
              return (
                <div key={sk}>
                  <button className="nav-group" onClick={() => setOpen((o) => ({ ...o, [sk]: !o[sk] }))} aria-expanded={isOpen}>
                    <GIcon /> <span className="nav-group-name">{SCRAPER_NAME[sk]}</span>
                    <IcChevronRight className={`nav-caret${isOpen ? ' open' : ''}`} />
                  </button>
                  {isOpen && SUBS.map(({ key, label, Icon }) => {
                    const id = `${sk}:${key}` as Nav;
                    return (
                      <button key={key} className={`nav-item nav-sub${nav === id ? ' active' : ''}`} onClick={() => setNav(id)}>
                        <Icon /> {label}
                      </button>
                    );
                  })}
                </div>
              );
            })}
            <button className={`nav-item${nav === 'compare' ? ' active' : ''}`} onClick={() => setNav('compare')}>
              <IcCompare /> Compare
            </button>
            <button className={`nav-item${nav === 'leads' ? ' active' : ''}`} onClick={() => setNav('leads')}>
              <IcRows /> Leads Table
            </button>
          </>
        ) : (
          <>
            <div className="nav-label">Warm Leads</div>
            {WARM_NAV.map(({ key, label, Icon }) => (
              <button key={key} className={`nav-item${warmNav === key ? ' active' : ''}`} onClick={() => setWarmNav(key)}>
                <Icon /> {label}
              </button>
            ))}
          </>
        )}

        <div className="sidebar-foot">
          <div className="user-menu-wrap">
            {/* Dropdown panel — rendered above the trigger */}
            {userMenuOpen && (
              <div className="user-menu">
                <a className="user-menu-item" href="/profile">
                  <IcLock /> My Profile
                </a>
                {currentUser?.isAdmin && (
                  <a className="user-menu-item" href="/admin/users">
                    <IcUsers /> User Management
                  </a>
                )}
                <button className="user-menu-item" onClick={toggleTheme}>
                  {theme === 'dark' ? <IcSun /> : <IcMoon />}
                  {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
                </button>
                <div className="user-menu-sep" />
                <button className="user-menu-item user-menu-item--danger" onClick={signOut}>
                  <IcLogout /> Sign Out
                </button>
              </div>
            )}

            {/* Trigger row */}
            <button
              className={`user user-trigger${userMenuOpen ? ' open' : ''}`}
              onClick={() => setUserMenuOpen(v => !v)}
              aria-haspopup="true"
              aria-expanded={userMenuOpen}
            >
              {currentUser?.photoPath
                ? <img className="avatar" src={currentUser.photoPath} alt="" style={{ objectFit: 'cover' }} />
                : <div className="avatar">{currentUser ? ((currentUser.firstName[0] ?? '') + (currentUser.lastName[0] ?? '')).toUpperCase() || '?' : 'KU'}</div>}
              <div className="user-id">
                <div className="user-name">{currentUser ? `${currentUser.firstName} ${currentUser.lastName}` : 'Kamal Uddin'}</div>
                <div className="user-mail">{currentUser?.jobRole || 'East River'}</div>
              </div>
              <IcChevronRight className={`user-caret${userMenuOpen ? ' open' : ''}`} />
            </button>
          </div>
        </div>
      </aside>

      <main className="main">
        <div className="topbar">
          {/* lives in the topbar, not the sidebar, so it can bring the sidebar back once hidden */}
          <button
            className="icon-btn sidebar-toggle"
            onClick={() => setSidebarOpen((v) => !v)}
            title={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
            aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
            aria-expanded={sidebarOpen}
          >
            <IcSidebar />
          </button>
          <div>
            <div className="page-title">{title}</div>
            <div className="page-sub">{sub}</div>
          </div>
          {/* The pill stays live (auto-polls every 15s); the running count moved
              into its tooltip so the header stops ticking. */}
          <div className="live" title={`Auto-refreshes every 15s · last updated ${ago}s ago`}>
            <span className="live-dot" /> Live
          </div>
          <div className="spacer" />
          <RangePicker range={range} label={rangeLabel} onChange={(r, l) => { setRange(r); setRangeLabel(l); }} />
          <button
            className={`icon-btn refresh-btn${refreshing ? ' spinning' : ''}`}
            onClick={manualRefresh}
            disabled={refreshing}
            title="Refresh now"
            aria-label="Refresh data now"
          >
            <IcRefresh />
          </button>
          <NotificationBell
            notifications={pipeNotifications}
            unreadCount={unreadCount}
            onMarkRead={handleMarkRead}
            onNotifClick={handleNotifClick}
            pipeline={pipe}
          />
        </div>

        <div className="content">{body}</div>
      </main>
    </div>
  );
}
