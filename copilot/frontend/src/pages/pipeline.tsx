import React from 'react'
import { useNav } from 'App'
import { usePoll } from 'lib/api'
import { Card, Kpi, Empty } from 'components/ui'
import { Lines, Glow, Legend, keysOf, zeroFill, Series } from 'components/charts'
import { GROUP_COLOR, OTHER, compact, num } from 'lib/theme'

type Data = {
  kpi: { indexed_per_min: number; fresh_avg_s: number | null; fresh_p95_s: number | null; total_lag: number; docs_total: number }
  indexed: { t: string; per_min: number; fresh_avg_s: number | null; fresh_p95_s: number | null }[]
  lag: any[]
  logstash: { t: string; in_per_s: number | null; out_per_s: number | null }[]
  containers: { name: string; cpu_pct: number; mem_mb: number; mem_pct: number }[]
  copilot: {
    answers: number
    hit_rate: number | null
    fresh_ms: number | null
    cached_ms: number | null
    series: { t: string; answers: number; cached: number; latency_ms: number | null }[]
  }
}

const STAGES = [
  ['Filebeat', 'tails files'],
  ['Kafka', 'logs.raw'],
  ['Logstash', 'parse + dedup'],
  ['Elasticsearch', 'logs-*'],
  ['Spark', 'detect'],
  ['Incidents', 'merge'],
  ['RAG index', 'chunks'],
  ['Copilot', 'answers'],
]

export default function Pipeline() {
  const { minutes } = useNav()
  const { data, error } = usePoll<Data>(`/dash/pipeline?minutes=${minutes}`)
  if (!data) return <Empty>{error ? 'Dashboard API unreachable' : 'Loading…'}</Empty>
  const k = data.kpi
  const c = data.copilot
  const groups = keysOf(data.lag, Object.keys(GROUP_COLOR))
  const lagSeries: Series[] = groups.map((g) => ({ key: g, color: GROUP_COLOR[g] ?? OTHER }))
  const cpuMax = Math.max(100, ...data.containers.map((x) => x.cpu_pct))

  return (
    <div className="grid grid-cols-12 gap-5">
      <Card className="col-span-12 !py-4">
        <ol className="flex flex-wrap items-center gap-y-2 text-sm">
          {STAGES.map(([name, what], i) => (
            <li key={name} className="flex items-center">
              <span className="rounded-2xl border border-brand/20 bg-brand/[0.06] px-3 py-1.5">
                <span className="font-medium text-ink">{name}</span> <span className="text-xs text-ink-mute">{what}</span>
              </span>
              {i < STAGES.length - 1 && <span className="mx-2 text-brand/60">→</span>}
            </li>
          ))}
        </ol>
      </Card>

      <div className="col-span-12 grid grid-cols-2 gap-5 lg:grid-cols-5">
        <Kpi label="Indexed / min" value={compact(k.indexed_per_min)} sub="last full minute" />
        <Kpi label="Freshness" value={num(k.fresh_avg_s)} unit="s" sub={`p95 ${num(k.fresh_p95_s)} s · Filebeat read → searchable`} />
        <Kpi label="Kafka backlog" value={compact(k.total_lag)} unit="msgs" tone={k.total_lag > 50000 ? 'alert' : undefined} sub="all consumer groups" />
        <Kpi label="Documents" value={compact(k.docs_total)} sub="in logs-*" />
        <Kpi
          label="Copilot answers"
          value={c.answers}
          sub={c.answers ? `${num(c.hit_rate)}% from cache · ${num(c.fresh_ms)} ms fresh · ${num(c.cached_ms)} ms cached` : 'none in this range'}
        />
      </div>

      <Card className="col-span-12 lg:col-span-6" title="Documents indexed per minute">
        <Glow data={data.indexed} k="per_min" label="indexed/min" />
      </Card>
      <Card
        className="col-span-12 lg:col-span-6"
        title="Freshness"
        right={
          <Legend
            series={[
              { key: 'avg', color: '#3ddc84' },
              { key: 'p95', color: '#e8efec', dash: '5 3' },
            ]}
          />
        }
      >
        <Lines
          data={data.indexed}
          unit=" s"
          height={200}
          series={[
            { key: 'fresh_avg_s', label: 'avg', color: '#3ddc84' },
            { key: 'fresh_p95_s', label: 'p95', color: '#e8efec', dash: '5 3' },
          ]}
        />
      </Card>

      <Card className="col-span-12 lg:col-span-6" title="Kafka consumer lag" right={<Legend series={lagSeries} />}>
        {groups.length ? <Lines data={zeroFill(data.lag, groups)} series={lagSeries} height={200} /> : <Empty>Metricbeat not running (full profile)</Empty>}
        <p className="mt-2 text-xs text-ink-mute">Spark tracks its offsets in its checkpoint, not a consumer group, so it isn't listed.</p>
      </Card>
      <Card
        className="col-span-12 lg:col-span-6"
        title="Logstash events / s"
        right={
          <Legend
            series={[
              { key: 'in', color: '#338ced' },
              { key: 'out', color: '#3ddc84', dash: '5 3' },
            ]}
          />
        }
      >
        <Lines
          data={data.logstash}
          unit="/s"
          height={200}
          series={[
            { key: 'in_per_s', label: 'in', color: '#338ced' },
            { key: 'out_per_s', label: 'out', color: '#3ddc84', dash: '5 3' },
          ]}
        />
      </Card>

      <Card className="col-span-12 lg:col-span-7" title="Containers" right={<span className="text-xs text-ink-mute">last 2 min · 100% = one core</span>}>
        <div className="grid grid-cols-1 gap-x-8 gap-y-2.5 md:grid-cols-2">
          {data.containers.map((x) => (
            <div key={x.name} className="text-sm">
              <div className="mb-1 flex justify-between">
                <span className="text-ink-soft">{x.name}</span>
                <span className="tabular-nums text-ink">
                  {num(x.cpu_pct)}% <span className="text-ink-mute">· {x.mem_mb} MB</span>
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-white/[0.05]">
                <div className="h-1.5 rounded-full bg-gradient-to-r from-brand-deep to-brand" style={{ width: `${(100 * x.cpu_pct) / cpuMax}%` }} />
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="col-span-12 lg:col-span-5" title="Copilot answer time">
        {c.answers ? (
          <Lines data={c.series} unit=" ms" height={200} series={[{ key: 'latency_ms', label: 'avg answer time', color: '#3ddc84' }]} />
        ) : (
          <Empty>Ask the copilot something to see its latency here</Empty>
        )}
      </Card>
    </div>
  )
}
