'use client';
// Recharts-based chart primitives, themed to the East River tokens.
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  PieChart, Pie, Cell, BarChart, Bar, Legend,
} from 'recharts';

export interface Series { key: string; label: string; color: string }

const axis = { fontSize: 11, fill: 'var(--text-3)' };

export function AreaTrend<T extends object>({ data, series }: { data: T[]; series: Series[] }) {
  const single = data.length === 1;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <defs>
          {series.map((s) => (
            <linearGradient key={s.key} id={`grad-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity={0.34} />
              <stop offset="100%" stopColor={s.color} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid vertical={false} stroke="var(--grid)" />
        <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} minTickGap={20} />
        <YAxis tick={axis} tickLine={false} axisLine={false} allowDecimals={false} width={34} />
        <Tooltip
          contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, fontSize: 12 }}
          labelStyle={{ color: 'var(--text)' }} itemStyle={{ color: 'var(--text-2)' }}
        />
        {series.map((s) => (
          <Area
            key={s.key} type="monotone" dataKey={s.key} name={s.label}
            stroke={s.color} strokeWidth={2.5} fill={`url(#grad-${s.key})`}
            dot={single ? { r: 4, fill: s.color } : false} activeDot={{ r: 5 }}
          />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}

export interface DonutDatum { name: string; value: number; color: string }

export function Donut({
  data, centerBig, centerLabel,
}: { data: DonutDatum[]; centerBig: React.ReactNode; centerLabel: string }) {
  const total = data.reduce((a, b) => a + b.value, 0);
  return (
    <div className="donut-box">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={total > 0 ? data : [{ name: 'none', value: 1, color: 'var(--surface-2)' }]}
            dataKey="value" innerRadius="72%" outerRadius="100%"
            startAngle={90} endAngle={-270} stroke="none" isAnimationActive={false}
          >
            {(total > 0 ? data : [{ name: 'none', value: 1, color: 'var(--surface-2)' }]).map((d, i) => (
              <Cell key={i} fill={d.color} />
            ))}
          </Pie>
          {total > 0 && (
            <Tooltip
              contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, fontSize: 12 }}
              itemStyle={{ color: 'var(--text-2)' }}
            />
          )}
        </PieChart>
      </ResponsiveContainer>
      <div className="donut-center">
        <div className="big num">{centerBig}</div>
        <div className="lbl">{centerLabel}</div>
      </div>
    </div>
  );
}

export interface CompareRow { label: string; api: number; gmap: number }

export function CompareBars({ data }: { data: CompareRow[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--grid)" />
        <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
        <YAxis tick={axis} tickLine={false} axisLine={false} width={34} />
        <Tooltip
          cursor={{ fill: 'var(--surface-hover)' }}
          contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, fontSize: 12 }}
          labelStyle={{ color: 'var(--text)' }} itemStyle={{ color: 'var(--text-2)' }}
        />
        <Legend wrapperStyle={{ fontSize: 12, color: 'var(--text-2)' }} />
        <Bar dataKey="api" name="API Leads Finder" fill="var(--emerald)" radius={[6, 6, 0, 0]} maxBarSize={34} />
        <Bar dataKey="gmap" name="Google Map Leads" fill="var(--electric)" radius={[6, 6, 0, 0]} maxBarSize={34} />
      </BarChart>
    </ResponsiveContainer>
  );
}
