'use client';
import { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { loadNotifications, markRead, formatAbsTime, type Notification } from '@/lib/notifications';
import { LogoMark } from '@/components/Logo';
import { IcBell } from '@/components/icons';

const TYPE_COLOR: Record<string, string> = {
  new_lead: 'var(--emerald)',
  reply: 'var(--linkedin)',
  opened: 'var(--gold)',
  followup: 'var(--electric)',
  interested: 'var(--coral)',
  change: 'var(--text-3)',
};

const TYPE_LABEL: Record<string, string> = {
  new_lead: 'New Lead',
  reply: 'Reply',
  opened: 'Opened',
  followup: 'Follow-up',
  interested: 'Interested',
  change: 'Change',
};

function groupByDate(notifs: Notification[]) {
  const map: Record<string, Notification[]> = {};
  for (const n of notifs) {
    const key = new Date(n.ts).toLocaleDateString('en-US', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
    });
    if (!map[key]) map[key] = [];
    map[key].push(n);
  }
  return Object.entries(map)
    .map(([date, items]) => ({ date, items }))
    .sort((a, b) => b.items[0].ts - a.items[0].ts);
}

function NotificationsContent() {
  const searchParams = useSearchParams();
  const pipeline = searchParams.get('pipeline') as 'warm' | 'cold' | null;
  const [groups, setGroups] = useState<Array<{ date: string; items: Notification[] }>>([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    document.body.style.overflow = 'auto';
    const all = loadNotifications();
    const filtered = pipeline ? all.filter(n => n.pipeline === pipeline) : all;
    setGroups(groupByDate([...filtered].reverse()));
    markRead();
    setMounted(true);
    return () => { document.body.style.overflow = ''; };
  }, [pipeline]);

  const pipelineLabel = pipeline === 'warm' ? 'Warm Leads' : pipeline === 'cold' ? 'Cold Leads' : null;

  return (
    <div className="notif-page">
      <div className="notif-page-header">
        <a href="/" className="notif-back-btn">&#8592; Dashboard</a>
        <div className="notif-page-brand">
          <LogoMark size={28} />
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
            <span className="notif-page-title">Notifications</span>
            {pipelineLabel && (
              <span style={{ fontSize: 11, color: 'var(--text-3)', fontWeight: 500 }}>{pipelineLabel} only</span>
            )}
          </div>
        </div>
        <div />
      </div>

      <div className="notif-page-body">
        {!mounted ? null : groups.length === 0 ? (
          <div className="notif-page-empty">
            <div className="notif-page-empty-icon">
              <IcBell style={{ width: 48, height: 48 }} />
            </div>
            <div className="notif-page-empty-text">No notifications yet</div>
            <div className="notif-page-empty-sub">
              {pipelineLabel
                ? `No ${pipelineLabel} notifications yet. Changes detected in your Google Sheets will appear here.`
                : 'Changes detected in your Google Sheets — new leads, replies, opens, follow-ups, and status changes — will appear here automatically.'}
            </div>
          </div>
        ) : (
          groups.map(({ date, items }) => (
            <div key={date} className="notif-date-group">
              <div className="notif-date-label">{date}</div>
              <div className="notif-date-items">
                {items.map((n) => (
                  <div
                    key={n.id}
                    className="notif-page-item"
                    style={{ cursor: n.snos?.length ? 'pointer' : 'default' }}
                    onClick={() => {
                      if (!n.snos?.length) return;
                      try { localStorage.setItem('er-hl', JSON.stringify({ snos: n.snos, pipeline: n.pipeline })); } catch { /* ignore */ }
                      window.location.href = '/';
                    }}
                  >
                    <div
                      className="notif-page-dot"
                      style={{ background: TYPE_COLOR[n.type] ?? 'var(--text-3)' }}
                    />
                    <div className="notif-page-item-content">
                      <div className="notif-page-item-row">
                        <span className="notif-page-item-title">{n.title}</span>
                        <span
                          className="notif-page-item-tag"
                          style={{ color: TYPE_COLOR[n.type] ?? 'var(--text-3)' }}
                        >
                          {TYPE_LABEL[n.type] ?? 'Change'}
                        </span>
                      </div>
                      <div className="notif-page-item-body">{n.body}</div>
                      <div className="notif-page-item-time">{formatAbsTime(n.ts)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default function NotificationsPage() {
  return (
    <Suspense>
      <NotificationsContent />
    </Suspense>
  );
}
