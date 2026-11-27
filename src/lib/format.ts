// Display formatting helpers (ported from the verified dashboard).
export const money = (n: number | undefined | null): string =>
  Number(n || 0).toLocaleString();

export const pct = (a: number, b: number): number =>
  b > 0 ? Math.round((a / b) * 100) : 0;

export const cap = (s: string | undefined | null): string =>
  String(s || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase());

export const initials = (s: string | undefined | null): string =>
  String(s || '?')
    .replace(/[^A-Za-z ]/g, '')
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || '?';

// Sort leads newest-first by Last Contact date. Dated rows come first (most
// recent at top); undated rows keep their original sheet order at the bottom.
export function byRecent<T extends { lastContact: string }>(list: T[]): T[] {
  return list
    .map((x, i) => ({ x, i }))
    .sort((p, q) => {
      const pd = p.x.lastContact, qd = q.x.lastContact;
      if (pd && qd) return pd < qd ? 1 : pd > qd ? -1 : p.i - q.i;
      if (pd && !qd) return -1;
      if (!pd && qd) return 1;
      return p.i - q.i;
    })
    .map((o) => o.x);
}

// Trend labels: take last N points (if range set) and format the date axis,
// passing through every metric field so charts can key into any of them.
export function trendLabels<T extends { date: string }>(
  trend: T[],
  rangeN: number,
): (T & { label: string })[] {
  let t = trend.slice();
  if (rangeN && t.length > rangeN) t = t.slice(-rangeN);
  return t.map((x) => {
    const d = new Date(x.date + 'T00:00:00');
    const label = isNaN(d.getTime())
      ? x.date
      : d.toLocaleDateString('en', { month: 'short', day: 'numeric' });
    return { ...x, label };
  });
}

/** The selected date window (inclusive, ISO yyyy-mm-dd). null = all time. */
export type DateRange = { from: string; to: string } | null;

// Continuous daily trend: fill EVERY day across the window with 0 on days that
// have no data — so the timeline is unbroken and "no activity" days show as
// zero instead of being skipped. With a window, plot exactly from→to (the data
// is already filtered server-side); without one, first activity date → today.
export function denseTrend<T extends { date: string }>(
  trend: T[],
  range: DateRange,
): (T & { label: string })[] {
  if (!trend.length) return [];
  const byDate = new Map(trend.map((t) => [t.date, t]));
  const zero: Record<string, number> = {};
  for (const k in trend[0]) if (k !== 'date') zero[k] = 0;
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  let start: Date, end: Date;
  if (range) {
    start = new Date(range.from + 'T00:00:00');
    end = new Date(range.to + 'T00:00:00');
  } else {
    start = new Date(trend[0].date + 'T00:00:00');
    end = new Date(); end.setHours(0, 0, 0, 0);
    // never end before the data does
    const last = new Date(trend[trend.length - 1].date + 'T00:00:00');
    if (last.getTime() > end.getTime()) end = last;
  }
  const out: (T & { label: string })[] = [];
  const MAX_DAYS = 400; // guard against an absurd window
  for (const d = new Date(start); d.getTime() <= end.getTime() && out.length < MAX_DAYS; d.setDate(d.getDate() + 1)) {
    const key = iso(d);
    const pt = (byDate.get(key) as T) || ({ date: key, ...zero } as unknown as T);
    out.push({ ...pt, label: d.toLocaleDateString('en', { month: 'short', day: 'numeric' }) });
  }
  return out;
}
