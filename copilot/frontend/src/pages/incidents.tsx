import React from 'react'
import { useNav } from 'App'
import { usePoll, kibanaDiscover } from 'lib/api'
import { Card, Kpi, BarList, ServiceTag, Status, Empty, ExtLink } from 'components/ui'
import { Stacked, Legend, keysOf, zeroFill } from 'components/charts'
import { SERVICE_COLOR, serviceColor, dayTime, duration } from 'lib/theme'

type Row = {
  incident_id: string
  status: string
  origin: string
  services: string[]
  rules: string[]
  anomaly_count: number
  started_at: string
  opened_at: string
  ended_at?: string
  detect_s: number | null
  duration_s: number | null
}
type Data = {
  kpi: { open: number; total: number; mean_time_to_detect_s: number | null; mean_duration_s: number | null }
  rows: Row[]
  by_origin: { origin: string; count: number }[]
  rules: { rule: string; count: number }[]
  over_time: any[]
}

const RULES: Record<string, string> = {
  zscore: 'z-score: a template far above its usual rate',
  new_template: 'new template: a message never seen before',
  error_ratio: 'error ratio: errors are a large share of the minute',
  fatal: 'fatal: any FATAL line',
}
export const postmortem = (id: string) =>
  `Write a short postmortem for incident ${id}: what happened, when, impact, probable origin, and supporting evidence.`

export default function Incidents() {
  const { ask, minutes } = useNav()
  const hours = Math.max(24, Math.round(minutes / 60))
  const { data, error } = usePoll<Data>(`/dash/incidents?hours=${hours}`)
  if (!data) return <Empty>{error ? 'Dashboard API unreachable' : 'Loading…'}</Empty>
  const k = data.kpi
  const origins = keysOf(data.over_time, Object.keys(SERVICE_COLOR))
  const series = origins.map((o) => ({ key: o, color: serviceColor(o) }))

  return (
    <div className="grid grid-cols-12 gap-5">
      <div className="col-span-12 grid grid-cols-2 gap-5 lg:grid-cols-4">
        <Kpi label="Open now" value={k.open} tone={k.open ? 'alert' : 'ok'} sub={k.open ? 'the copilot can summarize it' : 'nothing to investigate'} />
        <Kpi label={`Incidents, last ${hours} h`} value={k.total} />
        <Kpi label="Mean time to detect" value={duration(k.mean_time_to_detect_s)} sub="first anomalous minute → incident opened" />
        <Kpi label="Mean duration" value={duration(k.mean_duration_s)} sub="start → closed after 3 quiet minutes" />
      </div>

      <Card className="col-span-12" title="Incidents" right={<span className="text-xs text-ink-mute">newest first</span>}>
        {data.rows.length ? (
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="text-xs text-ink-mute">
                <tr className="text-left">
                  {['incident', 'status', 'origin', 'affected', 'rules', 'anomalies', 'opened', 'detected in', 'lasted', ''].map((h) => (
                    <th key={h} className="pb-2 font-normal">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.incident_id} className={`border-t border-white/[0.05] ${r.status === 'open' ? 'bg-red-500/[0.04]' : ''}`}>
                    <td className="py-2.5 font-mono text-xs text-ink">{r.incident_id}</td>
                    <td>
                      <Status status={r.status} />
                    </td>
                    <td>
                      <ServiceTag name={r.origin} />
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {r.services
                          .filter((s) => s !== r.origin)
                          .map((s) => (
                            <ServiceTag key={s} name={s} />
                          ))}
                      </div>
                    </td>
                    <td className="text-xs text-ink-soft">{r.rules.join(', ')}</td>
                    <td className="tabular-nums">{r.anomaly_count}</td>
                    <td className="text-xs text-ink-soft">{dayTime(r.opened_at)}</td>
                    <td className="tabular-nums">{duration(r.detect_s)}</td>
                    <td className="tabular-nums">{r.status === 'open' ? 'ongoing' : duration(r.duration_s)}</td>
                    <td className="whitespace-nowrap text-right">
                      <button className="btn-brand !px-3 !py-1 !text-xs" onClick={() => ask(postmortem(r.incident_id))}>
                        ✦ Summarize
                      </button>{' '}
                      <ExtLink
                        href={kibanaDiscover(
                          `service:(${r.services.map((s) => `"${s}"`).join(' or ')}) and level:(ERROR or FATAL or WARN)`,
                          new Date(new Date(r.started_at).getTime() - 120000),
                          r.ended_at ? new Date(new Date(r.ended_at).getTime() + 120000) : Date.now(),
                        )}
                      >
                        logs
                      </ExtLink>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>No incidents in the last {hours} h. Trigger one with the chaos script to see the cascade.</Empty>
        )}
      </Card>

      <Card className="col-span-12 lg:col-span-6" title="Incidents over time, by origin" right={<Legend series={series} />}>
        {origins.length ? <Stacked data={zeroFill(data.over_time, origins)} series={series} height={200} /> : <Empty>—</Empty>}
      </Card>
      <Card className="col-span-12 lg:col-span-3" title="Where incidents start">
        <BarList rows={data.by_origin.map((o) => ({ key: o.origin, label: o.origin, value: o.count }))} color={serviceColor} />
      </Card>
      <Card className="col-span-12 lg:col-span-3" title="Detection rules fired">
        <BarList
          rows={data.rules.map((r) => ({ key: r.rule, label: <span title={RULES[r.rule]}>{r.rule}</span>, value: r.count }))}
          color={() => '#3ddc84'}
        />
      </Card>
    </div>
  )
}
