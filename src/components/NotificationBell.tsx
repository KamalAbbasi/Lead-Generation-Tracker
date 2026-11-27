'use client';
import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { IcBell } from './icons';
import type { Notification } from '@/lib/notifications';
import { markRead, formatRelTime } from '@/lib/notifications';

interface Props {
  notifications: Notification[];
  unreadCount: number;
  onMarkRead: () => void;
  onNotifClick?: (notif: Notification) => void;
  pipeline: 'warm' | 'cold';
}

const TYPE_COLOR: Record<string, string> = {
  new_lead: 'var(--emerald)',
  reply: 'var(--linkedin)',
  opened: 'var(--gold)',
  followup: 'var(--electric)',
  interested: 'var(--coral)',
  change: 'var(--text-3)',
};

export function NotificationBell({ notifications, unreadCount, onMarkRead, onNotifClick, pipeline }: Props) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const router = useRouter();

  // Close when clicking outside the dropdown
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const goToPage = () => {
    setOpen(false);
    markRead();
    onMarkRead();
    router.push(`/notifications?pipeline=${pipeline}`);
  };

  const handleClick = () => {
    // Double-click detection: second click within 280ms opens the notifications page
    if (clickTimer.current) {
      clearTimeout(clickTimer.current);
      clickTimer.current = null;
      goToPage();
      return;
    }
    clickTimer.current = setTimeout(() => {
      clickTimer.current = null;
      if (!open) onMarkRead(); // mark as read when opening the dropdown
      setOpen(v => !v);
    }, 280);
  };

  // Show the 5 most recent notifications, newest first
  const recent = [...notifications].reverse().slice(0, 5);

  return (
    <div ref={wrapRef} className="notif-wrap">
      <button
        className={`icon-btn notif-btn${open ? ' active' : ''}`}
        onClick={handleClick}
        title="Notifications — double-click to open full history"
        aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
      >
        <IcBell />
        {unreadCount > 0 && (
          <span className="notif-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
        )}
      </button>

      {open && (
        <div className="notif-dropdown" role="menu">
          <div className="notif-dropdown-head">
            <span>Notifications</span>
            {unreadCount > 0 && (
              <span className="notif-unread-label">{unreadCount} new</span>
            )}
          </div>

          {recent.length === 0 ? (
            <div className="notif-empty">No notifications yet — changes in your sheets will appear here.</div>
          ) : (
            <>
              {recent.map((n) => (
                <div
                  key={n.id}
                  className="notif-item"
                  role="menuitem"
                  onClick={() => { if (n.snos?.length) { setOpen(false); onNotifClick?.(n); } }}
                  style={{ cursor: n.snos?.length ? 'pointer' : 'default' }}
                >
                  <div className="notif-item-row">
                    <span
                      className="notif-dot"
                      style={{ background: TYPE_COLOR[n.type] ?? 'var(--text-3)' }}
                    />
                    <div className="notif-item-body">
                      <div className="notif-item-title">{n.title}</div>
                      <div className="notif-item-detail">{n.body}</div>
                      <div className="notif-item-time">{formatRelTime(n.ts)}</div>
                    </div>
                  </div>
                </div>
              ))}
              <button className="notif-load-more" onClick={goToPage}>
                Load more →
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
