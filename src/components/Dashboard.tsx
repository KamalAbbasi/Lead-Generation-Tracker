'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import type { DashboardData } from '@/lib/types';
import { OverviewView, EmailView, LinkedinView, FollowupsView, CompareView } from './views';
import { LeadsView } from './LeadsView';
import { WarmOverview, WarmSources, WarmOutreach, WarmOutcomes } from './WarmViews';
import { WarmLeadsView } from './WarmLeadsView';
import { AllLeadsView } from './AllLeadsView';
import { RangePicker } from './RangePicker';
import type { DateRange } from '@/lib/format';
import { IcGrid, IcMail, IcLinkedin, IcTrend, IcRows, IcCompare, IcSun, IcMoon, IcDatabase, IcMapPin, IcChevronRight, IcLogout, IcSend, IcChart, IcSnow, IcFlame, IcSidebar, IcRefresh, IcLayers } from './icons';
import { LogoMark } from './Logo';
import { NotificationBell } from './NotificationBell';
import type { Notification, DataSnapshot } from '@/lib/notifications';
import { loadNotifications, saveNotifications, getReadTs, markRead, makeSnapshot, diffSnapshots } from '@/lib/notifications';

type Scraper = 'api' | 'gmap';
type SubView = 'email' | 'linkedin' | 'followups';
type Nav = 'overview' | 'compare' | 'leads' | `${Scraper}:${SubView}`;
type WarmNav = 'overview' | 'sources' | 'outreach' | 'outcomes' | 'leads' | 'all';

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
  { key: 'all', label: 'All Leads', Icon: IcLayers },
];
const WARM_TITLE: Record<WarmNav, [string, string]> = {
  overview: ['Warm Overview', 'Inbound & marketplace leads'],
  sources: ['Sources', 'Where your warm leads come from'],
  outreach: ['Outreach', 'Contact effort on warm leads'],
  outcomes: ['Outcomes', 'Lead status & active leads'],
  leads: ['Warm Leads', 'All warm leads · Master Sheet'],
  all: ['All Leads', 'Warm + Cold leads combined'],
};

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [nav, setNav] = useState<Nav>('overview');
  const [warmNav, setWarmNav] = useState<WarmNav>('overview');
  const [open, setOpen] = useState<Record<Scraper, boolean>>({ api: true, gmap: true });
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
  const [unreadCount, setUnreadCount] = useState(0);
  const prevSnapshotRef = useRef<DataSnapshot | null>(null);
  const [highlightSnos, setHighlightSnos] = useState<string[]>([]);
  const [highlightPipe, setHighlightPipe] = useState<'cold' | 'warm'>('warm');
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load persisted notifications after mount (localStorage unavailable during SSR)
  useEffect(() => {
    try {
      const all = loadNotifications();
      const readTs = getReadTs();
      setNotifications(all);
      setUnreadCount(all.filter(n => n.ts > readTs).length);
    } catch { /* ignore */ }
  }, []);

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
      if (highlightTimer.current) clearTimeout(highlightTimer.current);
      highlightTimer.current = setTimeout(() => setHighlightSnos([]), 6000);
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
    const prev = prevSnapshotRef.current;
    if (prev) {
      const newNotifs = diffSnapshots(prev, snap, data);
      if (newNotifs.length > 0) {
        setNotifications(all => {
          const updated = [...all, ...newNotifs].slice(-200);
          saveNotifications(updated);
          return updated;
        });
        setUnreadCount(c => c + newNotifs.length);
      }
    }
    prevSnapshotRef.current = snap;
  }, [data]);

  const handleMarkRead = useCallback(() => {
    markRead();
    setUnreadCount(0);
  }, []);

  const handleNotifClick = useCallback((notif: Notification) => {
    if (!notif.snos?.length) return;
    // Fall back to email detection for old notifications without a pipeline field
    const detectedPipe: 'warm' | 'cold' = notif.pipeline === 'warm' ? 'warm' : notif.pipeline === 'cold' ? 'cold' : (notif.snos.some(s => s.includes('@')) ? 'cold' : 'warm');
    if (detectedPipe === 'warm') { setPipe('warm'); setWarmNav('leads'); }
    else { setPipe('cold'); setNav('leads'); }
    setHighlightSnos(notif.snos);
    setHighlightPipe(detectedPipe);
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlightSnos([]), 6000);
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

  if (!data) {
    return (
      <div className="loading-wrap">
        <div className="splash">
          <LogoMark size={62} className="splash-mark" />
          <div className="splash-name">East River</div>
          <div className="splash-sub">Leads Outreach</div>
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
    body = warmNav === 'overview' ? <WarmOverview w={w} range={range} />
      : warmNav === 'sources' ? <WarmSources w={w} range={range} />
      : warmNav === 'outreach' ? <WarmOutreach w={w} range={range} />
      : warmNav === 'outcomes' ? <WarmOutcomes w={w} range={range} />
      : warmNav === 'all' ? <AllLeadsView data={data} />
      : <WarmLeadsView w={w} highlightSnos={highlightPipe === 'warm' ? highlightSnos : []} onHighlightClear={() => setHighlightSnos([])} />;
  } else if (nav === 'overview') body = <OverviewView d={data} range={range} />;
  else if (nav === 'compare') body = <CompareView d={data} range={range} />;
  else if (nav === 'leads') body = <LeadsView data={data} highlightEmails={highlightPipe === 'cold' ? highlightSnos : []} onHighlightClear={() => setHighlightSnos([])} />;
  else {
    const [sk, vk] = nav.split(':') as [Scraper, SubView];
    const s = data.scrapers[sk];
    body = vk === 'email' ? <EmailView s={s} range={range} />
      : vk === 'linkedin' ? <LinkedinView s={s} range={range} />
      : <FollowupsView s={s} range={range} />;
  }

  const GroupIcon: Record<Scraper, (p: object) => React.ReactElement> = { api: IcDatabase, gmap: IcMapPin };

  return (
    <div className={`app${sidebarOpen ? '' : ' sidebar-hidden'}`}>
      <aside className="sidebar">
        <div className="brand">
          <LogoMark size={38} />
          <div><div className="brand-name">Leads Outreach</div><div className="brand-sub">East River</div></div>
        </div>

        {/* pipeline mode switch — swaps the whole sidebar + pages */}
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
          <div className="user">
            <div className="avatar">KU</div>
            <div className="user-id">
              <div className="user-name">Kamal Uddin</div>
              <div className="user-mail">East River</div>
            </div>
            <button className="user-signout" onClick={signOut} title="Sign out" aria-label="Sign out">
              <IcLogout />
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
          <button className="icon-btn" onClick={toggleTheme} title="Toggle theme" aria-label="Toggle light or dark theme">
            {theme === 'dark' ? <IcSun /> : <IcMoon />}
          </button>
          <NotificationBell
            notifications={notifications}
            unreadCount={unreadCount}
            onMarkRead={handleMarkRead}
            onNotifClick={handleNotifClick}
          />
        </div>

        <div className="content">{body}</div>
      </main>
    </div>
  );
}
