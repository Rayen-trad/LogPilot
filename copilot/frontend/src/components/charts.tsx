import React from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { compact, hhmm, num } from 'lib/theme'

type Row = Record<string, any> & { t: string }
export type Series = { key: string; label?: string; color: string; dash?: string }

const Tip = ({ active, payload, label, unit = '' }: any) => {
  if (!active || !payload?.length) return null
  const rows = payload.filter((p: any) => p.value != null).sort((a: any, b: any) => b.value - a.value)
  return (
    <div className="rounded-2xl border border-white/10 bg-[#0d1210]/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      <div className="mb-1 font-medium text-ink">{hhmm(label)}</div>
      {rows.map((p: any) => (
        <div key={p.dataKey} className="flex items-center justify-between gap-4 text-ink-soft">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: p.color || p.stroke || p.fill }} />
            {p.name}
          </span>
          <span className="tabular-nums text-ink">
            {num(p.value)}
            {unit}
          </span>
        </div>
      ))}
    </div>
  )
}

const axes = (unit?: string) => [
  <CartesianGrid key="g" vertical={false} />,
  <XAxis key="x" dataKey="t" tickFormatter={hhmm} tickLine={false} axisLine={false} minTickGap={40} />,
  <YAxis key="y" tickFormatter={(v) => compact(v) + (unit ?? '')} tickLine={false} axisLine={false} width={46} />,
]

export const Legend = ({ series }: { series: Series[] }) => (
  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
    {series.map((s) => (
      <span key={s.key} className="flex items-center gap-1.5">
        <svg width="18" height="6">
          <line x1="0" y1="3" x2="18" y2="3" stroke={s.color} strokeWidth="2" strokeDasharray={s.dash || '0'} />
        </svg>
        {s.label ?? s.key}
      </span>
    ))}
  </div>
)

/** One line per series, crosshair tooltip. onPick(row, key) makes a point clickable. */
export const Lines = ({
  data,
  series,
  unit,
  height = 240,
  onPick,
}: {
  data: Row[]
  series: Series[]
  unit?: string
  height?: number
  onPick?: (row: Row) => void
}) => (
  <ResponsiveContainer width="100%" height={height}>
    <LineChart
      data={data}
      margin={{ top: 6, right: 8, left: 0, bottom: 0 }}
      onClick={(e: any) => onPick && e?.activePayload?.[0] && onPick(e.activePayload[0].payload)}
      style={onPick ? { cursor: 'pointer' } : undefined}
    >
      {axes(unit)}
      <Tooltip content={<Tip unit={unit} />} cursor={{ stroke: 'rgba(255,255,255,.18)' }} />
      {series.map((s) => (
        <Line
          key={s.key}
          dataKey={s.key}
          name={s.label ?? s.key}
          stroke={s.color}
          strokeDasharray={s.dash}
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4, strokeWidth: 2, stroke: '#0d1210' }}
          connectNulls
          isAnimationActive={false}
        />
      ))}
    </LineChart>
  </ResponsiveContainer>
)

/** Single-series glowing area (the "hero" trend). */
export const Glow = ({ data, k, unit, height = 200, color = '#3ddc84', label }: { data: Row[]; k: string; unit?: string; height?: number; color?: string; label: string }) => {
  const id = `g-${k}`
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.35} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        {axes(unit)}
        <Tooltip content={<Tip unit={unit} />} cursor={{ stroke: 'rgba(255,255,255,.18)' }} />
        <Area dataKey={k} name={label} stroke={color} strokeWidth={2} fill={`url(#${id})`} connectNulls isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  )
}

/** Stacked bars with a 2px surface gap between segments and rounded tops. */
export const Stacked = ({ data, series, unit, height = 220 }: { data: Row[]; series: Series[]; unit?: string; height?: number }) => (
  <ResponsiveContainer width="100%" height={height}>
    <BarChart data={data} margin={{ top: 6, right: 8, left: 0, bottom: 0 }} barCategoryGap="18%">
      {axes(unit)}
      <Tooltip content={<Tip unit={unit} />} cursor={{ fill: 'rgba(255,255,255,.04)' }} />
      {series.map((s, i) => (
        <Bar
          key={s.key}
          dataKey={s.key}
          name={s.label ?? s.key}
          stackId="a"
          fill={s.color}
          stroke="#0d1210"
          strokeWidth={1}
          radius={i === series.length - 1 ? [4, 4, 0, 0] : 0}
          isAnimationActive={false}
        />
      ))}
    </BarChart>
  </ResponsiveContainer>
)

/** Keys present in any row (except t), in a fixed preferred order. */
export const keysOf = (rows: Row[], order: string[] = []) => {
  const seen = new Set<string>()
  rows.forEach((r) => Object.keys(r).forEach((k) => k !== 't' && seen.add(k)))
  const all = Array.from(seen)
  return [...order.filter((k) => seen.has(k)), ...all.filter((k) => !order.includes(k)).sort()]
}

/** Fill missing keys with 0 so lines/bars don't gap. */
export const zeroFill = (rows: Row[], keys: string[]) => rows.map((r) => ({ ...Object.fromEntries(keys.map((k) => [k, 0])), ...r }))

export const ChartBox = ({ children }: { children: React.ReactNode }) => <div className="-ml-2">{children}</div>
