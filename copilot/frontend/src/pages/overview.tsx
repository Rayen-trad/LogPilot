import React from 'react'
import { useNav } from 'App'
import { usePoll, kibanaDiscover } from 'lib/api'
import { Card, Kpi, Delta, BarList, ServiceTag, LevelTag, Empty, ExtLink } from 'components/ui'
import { Lines, Stacked, Legend, keysOf, zeroFill, Series } from 'components/charts'
import { SERVICE_COLOR, SERVICE_DASH, LEVEL_COLOR, LEVEL_ORDER, serviceColor, hhmm, num, compact } from 'lib/theme'

type Overview = {
  kpi: {
    events_per_min: number
    events_delta: number | null
    error_rate: number
    error_rate_prev: number
    open_incidents: number
    p95_latency_ms: number | null
    p95_latency_delta: number | null
  }
  errors_by_service: any[]
  levels: any[]
  latency: any[]
  latency_by_endpoint: { endpoint: string; requests: number; p50: number; p95: number }[]
  sources: { source: string; count: number }[]
  services: { service: string; count: number; errors: number; error_rate: number }[]
  spiking: { service: string; template: string; level: string; count: number; zscore: number; baseline_mean: number; window_start: string }[]
}

const SHOP = Object.keys(SERVICE_COLOR)

export default function Overview() {
  const { ask, go, minutes } = useNav()
  const { data, error } = usePoll<Overview>(`/dash/overview?minutes=${minutes}`)
  if (!data) return <Empty>{error ? 'Dashboard API unreachable — is the copilot container up?' : 'Loading…'}</Empty>
  const k = data.kpi

  const svcKeys = keysOf(data.errors_by_service, SHOP)
  const svcSeries: Series[] = svcKeys.map((s) => ({ key: s, color: serviceColor(s), dash: SERVICE_DASH[s] }))
  const lvlKeys = keysOf(data.levels, LEVEL_ORDER)
  const lvlSeries: Series[] = lvlKeys.map((l) => ({ key: l, color: LEVEL_COLOR[l] ?? '#556' }))

  const pickSpike = (row: any) => {
    const worst = svcKeys.reduce((a, b) => ((row[b] ?? 0) > (row[a] ?? 0) ? b : a), svcKeys[0])
    if (!worst || !row[worst]) return
    ask(`Why did ${worst} errors spike around ${hhmm(row.t)}? What is the root cause and which services were affected?`)
  }

  return (
    <div className="grid grid-cols-12 gap-5">
      <div className="col-span-12 grid grid-cols-2 gap-5 lg:grid-cols-4">
        <Kpi label="Events / min" value={compact(k.events_per_min)} delta={<Delta value={k.events_delta} />} sub={`avg over the last ${minutes} min`} />
        <Kpi
          label="Error rate"
          value={num(k.error_rate)}
          unit="%"
          tone={k.error_rate > 5 ? 'alert' : undefined}
          delta={<Delta value={k.error_rate - k.error_rate_prev} unit=" pts" goodWhenUp={false} />}
          sub="ERROR + FATAL share of all lines"
        />
        <Kpi
          label="Open incidents"
          value={k.open_incidents}
          tone={k.open_incidents ? 'alert' : 'ok'}
          sub={
            <button className="hover:text-ink" onClick={() => go('incidents')}>
              {k.open_incidents ? 'View and ask the copilot →' : 'No anomaly is open'}
            </button>
          }
        />
        <Kpi
          label="p95 request latency"
          value={k.p95_latency_ms ?? '—'}
          unit="ms"
          delta={<Delta value={k.p95_latency_delta} goodWhenUp={false} />}
          sub="api-gateway, as customers see it"
        />
      </div>

      <Card
        className="col-span-12 xl:col-span-8"
        title="Errors per service"
        right={<span className="text-xs text-ink-mute">click a point to ask the copilot why</span>}
      >
        {svcKeys.length ? (
          <>
            <Lines data={zeroFill(data.errors_by_service, svcKeys)} series={svcSeries} height={280} onPick={pickSpike} />
            <div className="mt-3">
              <Legend series={svcSeries} />
            </div>
          </>
        ) : (
          <Empty>No errors in this range 🎉</Empty>
        )}
      </Card>

      <Card className="col-span-12 xl:col-span-4" title="What's spiking now" right={<span className="text-xs text-ink-mute">last 15 min, by z-score</span>}>
        {data.spiking.length ? (
          <ul className="scroll-thin max-h-[330px] space-y-2 overflow-y-auto pr-1">
            {data.spiking.map((s, i) => (
              <li key={i} className="group rounded-2xl border border-white/[0.05] bg-white/[0.02] p-3">
                <div className="mb-1.5 flex items-center gap-2">
                  <ServiceTag name={s.service} />
                  <LevelTag level={s.level} />
                  <span
                    className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                      s.zscore >= 3 ? 'bg-red-500/15 text-red-300' : 'bg-white/[0.06] text-ink-soft'
                    }`}
                    title="standard deviations above this template's usual rate"
                  >
                    z {num(s.zscore)}
                  </span>
                </div>
                <p className="truncate font-mono text-xs text-ink-soft" title={s.template}>
                  {s.template}
                </p>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-ink-mute">
                  <span>
                    {s.count}/min · usual {num(s.baseline_mean)} · {hhmm(s.window_start)}
                  </span>
                  <button
                    className="text-brand opacity-0 transition group-hover:opacity-100"
                    onClick={() => ask(`Why is "${s.template}" spiking in ${s.service} around ${hhmm(s.window_start)}?`)}
                  >
                    Ask →
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Nothing above baseline</Empty>
        )}
      </Card>

      <Card className="col-span-12 lg:col-span-6" title="Log level mix" right={<Legend series={lvlSeries} />}>
        <Stacked data={zeroFill(data.levels, lvlKeys)} series={lvlSeries} />
      </Card>

      <Card
        className="col-span-12 lg:col-span-6"
        title="Request latency"
        right={
          <Legend
            series={[
              { key: 'p50', color: '#3ddc84' },
              { key: 'p95', color: '#e8efec', dash: '5 3' },
            ]}
          />
        }
      >
        <Lines
          data={data.latency}
          unit=" ms"
          height={170}
          series={[
            { key: 'p50', color: '#3ddc84' },
            { key: 'p95', color: '#e8efec', dash: '5 3' },
          ]}
        />
        <table className="mt-3 w-full text-sm">
          <thead className="text-xs text-ink-mute">
            <tr>
              <th className="text-left font-normal">endpoint</th>
              <th className="text-right font-normal">requests</th>
              <th className="text-right font-normal">p50</th>
              <th className="text-right font-normal">p95</th>
            </tr>
          </thead>
          <tbody>
            {data.latency_by_endpoint.map((e) => (
              <tr key={e.endpoint} className="border-t border-white/[0.05]">
                <td className="py-1.5 font-mono text-xs">{e.endpoint}</td>
                <td className="text-right tabular-nums">{compact(e.requests)}</td>
                <td className="text-right tabular-nums">{num(e.p50)} ms</td>
                <td className="text-right tabular-nums">{num(e.p95)} ms</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card className="col-span-12 lg:col-span-8" title="Service health">
        <table className="w-full text-sm">
          <thead className="text-xs text-ink-mute">
            <tr>
              <th className="pb-2 text-left font-normal">service</th>
              <th className="pb-2 text-right font-normal">lines</th>
              <th className="pb-2 text-right font-normal">errors</th>
              <th className="w-1/3 pb-2 pl-6 text-left font-normal">error rate</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data.services.map((s) => (
              <tr key={s.service} className="border-t border-white/[0.05]">
                <td className="py-2">
                  <ServiceTag name={s.service} />
                </td>
                <td className="text-right tabular-nums">{compact(s.count)}</td>
                <td className="text-right tabular-nums">{compact(s.errors)}</td>
                <td className="pl-6">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 flex-1 rounded-full bg-white/[0.05]">
                      <div
                        className="h-1.5 rounded-full"
                        style={{ width: `${Math.min(100, s.error_rate)}%`, background: s.error_rate > 5 ? '#ef4444' : '#3ddc84' }}
                      />
                    </div>
                    <span className="w-12 text-right text-xs tabular-nums text-ink-soft">{num(s.error_rate)}%</span>
                  </div>
                </td>
                <td className="pl-3 text-right">
                  <ExtLink href={kibanaDiscover(`service:"${s.service}" and level:(ERROR or FATAL)`, Date.now() - minutes * 60000)}>logs</ExtLink>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card className="col-span-12 lg:col-span-4" title="Volume per source">
        <BarList
          rows={data.sources.map((s) => ({ key: s.source, label: s.source, value: s.count }))}
          color={() => '#3ddc84'}
          format={compact}
        />
      </Card>
    </div>
  )
}
