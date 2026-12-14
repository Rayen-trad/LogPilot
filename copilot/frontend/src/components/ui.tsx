import React from 'react'
import { LEVEL_COLOR, serviceColor } from 'lib/theme'

export const Logo = ({ className = '' }: { className?: string }) => (
  <span className={`font-pixel text-[26px] leading-none tracking-wide select-none ${className}`}>
    <span className="text-ink">Log</span>
    <span className="text-brand drop-shadow-[0_0_10px_rgba(61,220,132,.55)]">Pilot</span>
  </span>
)

/** The copilot's identity: a glowing green orb, pulsing while it thinks. */
export const Orb = ({ size = 40, busy = false }: { size?: number; busy?: boolean }) => (
  <span
    className={`relative inline-block shrink-0 rounded-full ${busy ? 'animate-orb' : ''}`}
    style={{
      width: size,
      height: size,
      background:
        'radial-gradient(circle at 32% 28%, #eafff2 0%, #8ef5b8 14%, #22c55e 42%, #0b5e2e 78%, #052613 100%)',
      boxShadow: `0 0 ${size / 2}px ${size / 8}px rgba(34,197,94,.35), inset 0 -${size / 8}px ${size / 4}px rgba(0,0,0,.45)`,
    }}
  >
    <span
      className="absolute rounded-full bg-white/80 blur-[1px]"
      style={{ width: size / 6, height: size / 6, left: '26%', top: '22%' }}
    />
  </span>
)

export const Card = ({
  title,
  right,
  children,
  className = '',
}: {
  title?: React.ReactNode
  right?: React.ReactNode
  children: React.ReactNode
  className?: string
}) => (
  <section className={`card animate-rise ${className}`}>
    {(title || right) && (
      <header className="mb-4 flex items-center justify-between gap-3">
        <h3 className="card-title">{title}</h3>
        <div className="flex items-center gap-2">{right}</div>
      </header>
    )}
    {children}
  </section>
)

/** Up/down badge; `goodWhenUp` decides green or red. */
export const Delta = ({ value, unit = '%', goodWhenUp = true }: { value?: number | null; unit?: string; goodWhenUp?: boolean }) => {
  if (value == null || !isFinite(value)) return null
  const up = value >= 0
  const good = up === goodWhenUp
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        good ? 'bg-brand/90 text-black' : 'bg-red-500/90 text-white'
      }`}
      title="vs the previous period"
    >
      {up ? '↗' : '↘'} {Math.abs(value).toFixed(1)}
      {unit}
    </span>
  )
}

export const Kpi = ({
  label,
  value,
  unit,
  delta,
  sub,
  tone,
}: {
  label: string
  value: React.ReactNode
  unit?: string
  delta?: React.ReactNode
  sub?: React.ReactNode
  tone?: 'alert' | 'ok'
}) => (
  <div className="card animate-rise relative overflow-hidden">
    {tone === 'alert' && (
      <span className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-red-500/25 blur-2xl" />
    )}
    <div className="flex items-center justify-between text-sm text-ink-soft">
      {label}
      {delta}
    </div>
    <div className="mt-3 flex items-baseline gap-1.5">
      <span className={`text-[34px] font-semibold leading-none tracking-tight ${tone === 'alert' ? 'text-red-400' : 'text-white'}`}>
        {value}
      </span>
      {unit && <span className="text-sm text-ink-mute">{unit}</span>}
    </div>
    {sub && <div className="mt-2 text-xs text-ink-mute">{sub}</div>}
  </div>
)

export const ServiceTag = ({ name }: { name: string }) => (
  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] px-2 py-0.5 text-xs text-ink-soft">
    <span className="h-2 w-2 rounded-full" style={{ background: serviceColor(name) }} />
    {name}
  </span>
)

export const LevelTag = ({ level }: { level: string }) => (
  <span
    className="rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wide"
    style={{ background: `${LEVEL_COLOR[level] ?? '#334'}33`, color: LEVEL_COLOR[level] === '#2f5a46' ? '#7fd3a5' : LEVEL_COLOR[level] }}
  >
    {level}
  </span>
)

export const Status = ({ status }: { status: string }) =>
  status === 'open' ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2 py-0.5 text-xs font-medium text-red-400">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" /> open
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/10 px-2 py-0.5 text-xs text-brand">
      ✓ closed
    </span>
  )

/** Horizontal bar list: names stay in text ink, the bar carries the colour. */
export const BarList = ({
  rows,
  color,
  format = (n: number) => String(n),
}: {
  rows: { label: React.ReactNode; value: number; key: string }[]
  color: (key: string) => string
  format?: (n: number) => string
}) => {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.key} className="text-sm">
          <div className="mb-1 flex justify-between gap-3">
            <span className="truncate text-ink-soft">{r.label}</span>
            <span className="tabular-nums text-ink">{format(r.value)}</span>
          </div>
          <div className="h-1.5 rounded-full bg-white/[0.05]">
            <div className="h-1.5 rounded-full" style={{ width: `${(100 * r.value) / max}%`, background: color(r.key) }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

export const Empty = ({ children }: { children: React.ReactNode }) => (
  <div className="flex h-full min-h-[120px] items-center justify-center text-sm text-ink-mute">{children}</div>
)

export const ExtLink = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a className="btn" href={href} target="_blank" rel="noreferrer">
    {children} <span aria-hidden>↗</span>
  </a>
)
