'use client';
// Date-range picker: quick presets + a working two-way calendar. Emits a REAL
// {from,to} window (ISO yyyy-mm-dd) — or null for all time — which the API uses
// to filter the dashboard by the actual dates in the sheet.
import { useState, useRef, useEffect } from 'react';
import type { DateRange } from '@/lib/format';
import { IcCalendar, IcChevronDown } from './icons';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fromIso = (s: string) => new Date(s + 'T00:00:00');
const fmt = (d: Date) => `${SHORT[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
const short = (d: Date) => `${SHORT[d.getMonth()]} ${d.getDate()}`;
const midnight = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

/** Build the {from,to} window for a "last N days" preset, ending today. */
export function presetRange(days: number): DateRange {
  const to = midnight();
  const from = new Date(to); from.setDate(from.getDate() - (days - 1));
  return { from: iso(from), to: iso(to) };
}

// Day / week / month / rolling presets — a date range is for single days,
// weeks and months too, not just arbitrary spans.
const PRESETS: { label: string; build: () => DateRange }[] = [
  { label: 'Today', build: () => { const t = midnight(); return { from: iso(t), to: iso(t) }; } },
  { label: 'Yesterday', build: () => { const y = midnight(); y.setDate(y.getDate() - 1); return { from: iso(y), to: iso(y) }; } },
  { label: 'Last 7 days', build: () => presetRange(7) },
  { label: 'Last 30 days', build: () => presetRange(30) },
  { label: 'This week', build: () => { const t = midnight(); const s = new Date(t); s.setDate(s.getDate() - s.getDay()); return { from: iso(s), to: iso(t) }; } },
  { label: 'This month', build: () => { const t = midnight(); return { from: iso(new Date(t.getFullYear(), t.getMonth(), 1)), to: iso(t) }; } },
  { label: 'Last month', build: () => { const t = midnight(); const s = new Date(t.getFullYear(), t.getMonth() - 1, 1); const e = new Date(t.getFullYear(), t.getMonth(), 0); return { from: iso(s), to: iso(e) }; } },
];

export function RangePicker({ range, label, onChange }: {
  range: DateRange; label: string; onChange: (range: DateRange, label: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Calendar starts on the current selection (or today).
  const initStart = range ? fromIso(range.from) : new Date();
  const initEnd = range ? fromIso(range.to) : new Date();
  const [viewY, setViewY] = useState(initEnd.getFullYear());
  const [viewM, setViewM] = useState(initEnd.getMonth());
  const [selStart, setSelStart] = useState<Date>(initStart);
  const [selEnd, setSelEnd] = useState<Date | null>(initEnd);

  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const applyPreset = (p: { label: string; build: () => DateRange }) => {
    const r = p.build();
    onChange(r, p.label);
    // reflect the preset in the calendar so it stays in sync
    if (r) { const s = fromIso(r.from), e = fromIso(r.to); setSelStart(s); setSelEnd(e); setViewY(e.getFullYear()); setViewM(e.getMonth()); }
    setOpen(false);
  };
  const applyAll = () => { onChange(null, 'All time'); setOpen(false); };

  // 1st click starts a new selection, 2nd click completes it (either direction).
  const pickDay = (d: Date) => {
    if (selEnd) { setSelStart(d); setSelEnd(null); return; } // range complete -> start over
    if (d < selStart) { setSelEnd(selStart); setSelStart(d); } else setSelEnd(d); // finish the range
  };

  const applyCalendar = () => {
    const end = selEnd || selStart;
    // Emit the ACTUAL picked dates — no "last N days" guessing.
    onChange({ from: iso(selStart), to: iso(end) }, `${short(selStart)} – ${fmt(end)}`);
    setOpen(false);
  };

  const shiftMonth = (delta: number) => {
    let m = viewM + delta, y = viewY;
    if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; }
    setViewM(m); setViewY(y);
  };

  const firstDow = new Date(viewY, viewM, 1).getDay();
  const daysInMonth = new Date(viewY, viewM + 1, 0).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(viewY, viewM, d));

  const end = selEnd || selStart;
  const inRange = (d: Date) => selEnd != null && d > selStart && d < end;
  const isStart = (d: Date) => d.toDateString() === selStart.toDateString();
  const isEnd = (d: Date) => selEnd != null && d.toDateString() === selEnd.toDateString();

  return (
    <div className="range-wrap" ref={ref}>
      <button className="range" onClick={() => setOpen((o) => !o)}>
        <IcCalendar />
        <span>{label}</span>
        <IcChevronDown style={{ width: 13, height: 13 }} />
      </button>
      {open && (
        <div className="range-menu">
          <div className="cal-presets">
            {PRESETS.map((p) => (
              <button key={p.label} className={`cal-preset${label === p.label ? ' on' : ''}`} onClick={() => applyPreset(p)}>{p.label}</button>
            ))}
            <button className={`cal-preset${label === 'All time' ? ' on' : ''}`} onClick={applyAll}>All time</button>
          </div>
          <div className="cal-main">
            <div className="cal-head">
              <button className="cal-nav" onClick={() => shiftMonth(-1)}>‹</button>
              <span>{MONTHS[viewM]} {viewY}</span>
              <button className="cal-nav" onClick={() => shiftMonth(1)}>›</button>
            </div>
            <div className="cal-dow"><span>Su</span><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span></div>
            <div className="cal-grid">
              {cells.map((d, i) => d === null
                ? <span key={i} className="cal-day empty" />
                : <button key={i} className={`cal-day${isStart(d) ? ' range-start' : ''}${isEnd(d) ? ' range-end' : ''}${inRange(d) ? ' in-range' : ''}`} onClick={() => pickDay(d)}>{d.getDate()}</button>
              )}
            </div>
            <div className="cal-foot">
              <span className="cal-range-label">{short(selStart)} – {fmt(end)}</span>
              <div className="cal-actions">
                {/* Clear = drop the filter entirely (back to All time) */}
                <button className="cal-btn" onClick={applyAll} disabled={!range} title="Show all time">Clear</button>
                <button className="cal-btn" onClick={() => setOpen(false)}>Cancel</button>
                <button className="cal-btn primary" onClick={applyCalendar}>Apply</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
