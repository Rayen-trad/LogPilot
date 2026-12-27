import React from 'react'
import { AbsoluteFill, Html5Audio, Sequence, interpolate, random, spring, staticFile, useCurrentFrame } from 'remotion'
import { Bg, C, Caption, FPS, G, Logo, MONO, Ring, SANS, Screen, Speed, clamp, ease, s, useEnter } from './ui'
import { FACTS, LINES, RESULTS, TK, VOICE, box, mark } from './data'

const lineColor = (l: string) => (/ (ERROR|FATAL) /.test(l) ? '#ff6b6b' : / WARN /.test(l) ? C.amber : C.soft)
const firstErr = Math.max(0, LINES.findIndex((l) => / ERROR /.test(l)))

const Flood: React.FC = () => {
  const f = useCurrentFrame(), t = f / FPS
  const LH = 34
  const pos = 90 * t + 16 * t ** 3 // px, accelerating
  const start = Math.max(0, firstErr - Math.floor((90 * 4.2 + 16 * 4.2 ** 3 + 900) / LH)) // errors arrive with the text
  const i0 = Math.floor(pos / LH)
  const rows = Array.from({ length: 34 }, (_, k) => i0 + k)
  const word = (from: number, to: number, el: React.ReactNode, size = 120) => {
    if (t < from || t >= to) return null
    const k = spring({ frame: f - s(from), fps: FPS, config: { damping: 13, stiffness: 180 } })
    return <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', background: 'radial-gradient(900px 340px at 50% 50%, rgba(7,10,9,.94), rgba(7,10,9,.35) 75%, transparent)' }}><div style={{ fontSize: size, fontWeight: 700, letterSpacing: -4, transform: `scale(${1.5 - 0.5 * k})`, opacity: k }}>{el}</div></AbsoluteFill>
  }
  if (t >= 7.6) return <AbsoluteFill style={{ background: '#000' }} />
  return (
    <Bg>
      <AbsoluteFill style={{ filter: `blur(${interpolate(t, [4.4, 7], [0, 3], clamp)}px)`, transform: `scale(${1 + t * 0.012})` }}>
        {rows.map((i) => {
          const l = LINES[(start + i) % LINES.length]
          return <div key={i} style={{ position: 'absolute', left: 70, top: i * LH - pos, fontFamily: MONO, fontSize: 23, whiteSpace: 'pre', color: lineColor(l), opacity: 0.8 }}>{l}</div>
        })}
      </AbsoluteFill>
      {word(0.6, 3.9, <>A small shop. <G>1,300 log lines</G> a minute.</>, 82)}
      {word(4.6, 6.1, <>Something just <G c={C.red}>broke</G>.</>)}
      {word(6.1, 7.6, <>Where?</>, 190)}
    </Bg>
  )
}

export const LogoBuild: React.FC<{ tag?: string }> = ({ tag }) => {
  const f = useCurrentFrame()
  const P = 20, W = 1060, H = 300
  const k = useEnter(1.2)
  return (
    <Bg>
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ position: 'relative', width: W, height: H, display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `scale(${interpolate(f, [0, s(4)], [0.96, 1.04])})` }}>
          <Logo size={230} />
          {Array.from({ length: (W / P) * (H / P) }, (_, i) => {
            const x = i % (W / P), y = Math.floor(i / (W / P))
            const at = (x / (W / P)) * 16 + random(`p${i}`) * 14
            if (f > at + 5) return null
            return <div key={i} style={{ position: 'absolute', left: x * P, top: y * P, width: P + 0.5, height: P + 0.5, background: f > at && random(`c${i}`) > 0.8 ? C.brand : '#080c0a' }} />
          })}
        </div>
        {tag && <div style={{ fontSize: 40, color: C.soft, opacity: k, transform: `translateY(${(1 - k) * 20}px)`, marginTop: 6 }}>{tag}</div>}
      </AbsoluteFill>
    </Bg>
  )
}

const CMD = 'chaos.py payment-outage'
export const Terminal: React.FC<{ w: number; h: number; typeAt: number; runAt: number; now: number; cmd?: string; out?: string }> = ({ w, h, typeAt, runAt, now, cmd = CMD, out = FACTS.command }) => {
  // `now` = seconds since injection; the log lines shown are the ones really written by then
  const t = useCurrentFrame() / FPS
  const typed = cmd.slice(0, Math.max(0, Math.floor((t - typeAt) * 26)))
  const iso = new Date(new Date(FACTS.injected).getTime() + now * 1000).toISOString().slice(0, 19).replace('T', ' ')
  const n = LINES.findIndex((l) => l.slice(0, 19) > iso)
  const end = n < 0 ? LINES.length : n
  const visible = Math.floor((h - 190) / 25)
  return (
    <div style={{ width: w, height: h, borderRadius: 22, overflow: 'hidden', background: '#0a0e0c', border: '1px solid rgba(255,255,255,.12)', boxShadow: '0 50px 120px -30px #000', fontFamily: MONO, fontSize: 17, position: 'relative' }}>
      <div style={{ height: 38, background: '#111614', display: 'flex', alignItems: 'center', gap: 9, padding: '0 16px', color: C.mute, fontSize: 14 }}>
        {['#ff5f57', '#febc2e', '#28c840'].map((x) => <span key={x} style={{ width: 12, height: 12, borderRadius: 9, background: x }} />)}<span style={{ margin: '0 auto' }}>terminal</span>
      </div>
      <div style={{ padding: '18px 22px', whiteSpace: 'pre', borderBottom: '1px solid rgba(255,255,255,.07)', height: 92, fontSize: 23, boxSizing: 'border-box' }}>
        <span style={{ color: C.brand }}>$ </span>{typed}{(t < runAt || Math.floor(t * 2) % 2 === 0) && <span style={{ background: C.brand }}> </span>}
        <div style={{ color: C.red, fontSize: 15, marginTop: 8, opacity: t > runAt ? 1 : 0 }}>{out}</div>
      </div>
      <div style={{ padding: '14px 22px', lineHeight: '25px' }}>
        {LINES.slice(Math.max(0, end - visible), end).map((l, i) => <div key={end - visible + i} style={{ whiteSpace: 'pre', color: lineColor(l) }}>{l.slice(11)}</div>)}
      </div>
    </div>
  )
}

export const Timer: React.FC<{ now: number; done: number }> = ({ now, done }) => {
  const f = useCurrentFrame()
  const hit = now >= done
  if (now < 0) return null
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 44, display: 'flex', justifyContent: 'center' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 26, padding: '16px 40px', borderRadius: 99, background: 'rgba(5,8,7,.93)', border: `2px solid ${hit ? C.brand : C.red}`, boxShadow: `0 0 70px -10px ${hit ? C.brand : C.red}`, transform: `scale(${hit ? 1.06 : 1 + 0.01 * Math.sin(f / 3)})` }}>
        <span style={{ fontFamily: MONO, fontSize: 62, fontWeight: 600, color: hit ? C.brand : C.ink, minWidth: 230 }}>{Math.min(now, done).toFixed(1)} s</span>
        <span style={{ fontSize: 34, fontWeight: 600 }}>{hit ? <>{FACTS.incident} opened</> : 'since the failure'}</span>
      </div>
    </div>
  )
}

export const Split: React.FC<{ typeAt?: number; runAt?: number }> = ({ typeAt = 0.6, runAt = 2 }) => {
  const t = useCurrentFrame() / FPS
  const left = useEnter(0), right = useEnter(0.15)
  const from = mark(TK.ov, 'inject') - runAt
  const now = t - runAt
  return (
    <Bg>
      <div style={{ position: 'absolute', left: 40, top: 70, transform: `translateX(${(1 - left) * -900}px)` }}><Terminal w={890} h={890} typeAt={typeAt} runAt={runAt} now={now} /></div>
      <div style={{ position: 'absolute', left: 970, top: 70, transform: `translateX(${(1 - right) * 1000}px)` }}>
        <Screen take={TK.ov} from={Math.max(0, from)} w={910} h={852} cursor={false} cams={[{ t: 0, x: 580, y: 450, z: 1 }]} />
      </div>
      <Timer now={now} done={FACTS.delay_s} />
    </Bg>
  )
}

const IncidentShot: React.FC = () => {
  const row = box(TK.inc, 'row'), org = box(TK.inc, 'origin')
  const k = useEnter(0)
  return (
    <Bg>
      <div style={{ position: 'absolute', left: 160, top: 50, transform: `perspective(2200px) rotateX(${(1 - k) * 24}deg) translateY(${(1 - k) * 240}px)`, opacity: k }}>
        <Screen take={TK.inc} from={mark(TK.inc, 'incident-visible') - 0.8} cams={[{ t: 0, z: 1 }, { t: 0.9, x: 520, y: row.y + 20, z: 1.9 }, { t: 3, x: org.x + 170, y: row.y + 20, z: 2.7 }]}>
          <Ring x={row.x} y={row.y} w={row.w} h={row.h} at={1.3} color={C.red} />
          <Ring x={org.x - 2} y={org.y + 9} w={105} h={org.h - 18} at={3.5} />
        </Screen>
      </div>
      <Caption from={0.6} to={3} text={<>Three services failing. <G>One incident.</G></>} />
      <Caption from={3.3} to={5.8} text={<>And where it started: <G>{FACTS.origin}</G></>} />
    </Bg>
  )
}

const Frame: React.FC<{ children: React.ReactNode; slide?: 'x' | 'y' | 'none' }> = ({ children, slide = 'y' }) => {
  const k = useEnter(0, 20)
  return <div style={{ position: 'absolute', left: 160, top: 50, opacity: slide === 'none' ? 1 : Math.min(1, k * 1.4), transform: slide === 'x' ? `translateX(${(1 - k) * 1700}px)` : slide === 'y' ? `translateY(${(1 - k) * 300}px)` : 'none' }}>{children}</div>
}

const CopilotShot: React.FC = () => {
  const T = TK.copilot, card = box(T, 'card')
  const typing = mark(T, 'typing'), sent = mark(T, 'sent'), first = mark(T, 'first-token'), cited = mark(T, 'cited')
  const r1 = Math.max(1, (sent + 0.3 - typing + 0.4) / 3)
  const row = TK.kline.events.find((e) => e.type === 'move')?.to
  return (
    <Bg>
      <Sequence durationInFrames={s(3)}><Frame><Screen take={T} from={typing - 0.4} rate={r1} cams={[{ t: 0, z: 1 }, { t: 0.3, x: 800, y: 480, z: 1.55 }]} /></Frame></Sequence>
      <Sequence from={s(3)} durationInFrames={s(3.5)}><Frame slide="none"><Screen take={T} from={first - 0.5} cams={[{ t: 0, z: 1 }, { t: 0.6, x: 560, y: 380, z: 1.35, d: 1.4 }]} /></Frame></Sequence>
      <Sequence from={s(6.5)} durationInFrames={s(2.4)}><Frame slide="none"><Screen take={T} from={cited - 0.6} cams={[{ t: 0, x: 560, y: 380, z: 1.35 }, { t: 0.5, x: card.x + card.w / 2, y: card.y + card.h / 2, z: 2.1, d: 0.7 }]}><Ring x={card.x} y={card.y} w={card.w} h={card.h} at={1.1} /></Screen></Frame></Sequence>
      <Sequence from={s(8.9)} durationInFrames={s(3.1)}><Frame slide="x"><Screen take={TK.kline} url="localhost:5601 · Kibana" from={0.5} cams={[{ t: 0, z: 1 }, { t: 0.8, x: 850, y: row?.y ?? 500, z: 1.45 }]} /></Frame></Sequence>
      <Caption from={0.3} to={2.8} text={<>Ask in <G>plain English</G></>} />
      <Caption from={3.3} to={6.3} text={<>Answers from <G>live logs</G></>} />
      <Caption from={6.8} to={8.8} text={<>Every claim has a <G>source</G></>} />
      <Caption from={9.3} to={11.9} text={<>Down to the <G>exact log line</G></>} />
    </Bg>
  )
}

export const Count: React.FC<{ to: number; at?: number; dur?: number; dec?: number }> = ({ to, at = 0, dur = 1.1, dec = 0 }) => {
  const f = useCurrentFrame()
  const v = interpolate(f, [s(at), s(at + dur)], [0, to], { ...clamp, easing: ease })
  return <>{v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec })}</>
}
export const Stat: React.FC<{ at: number; big: React.ReactNode; label: string; note: string }> = ({ at, big, label, note }) => {
  const k = useEnter(at)
  return (
    <div style={{ width: 820, height: 380, boxSizing: 'border-box', padding: '40px 52px', borderRadius: 40, background: 'rgba(255,255,255,.035)', border: '1px solid rgba(255,255,255,.09)', opacity: k, transform: `translateY(${(1 - k) * 90}px) scale(${0.92 + 0.08 * k})` }}>
      <div style={{ fontSize: 136, fontWeight: 700, letterSpacing: -6, color: C.brand, lineHeight: 1.1, fontFamily: SANS, whiteSpace: 'nowrap' }}>{big}</div>
      <div style={{ fontSize: 40, fontWeight: 600, marginTop: 14 }}>{label}</div>
      <div style={{ fontSize: 26, color: C.mute, marginTop: 8 }}>{note}</div>
    </div>
  )
}
export const Numbers: React.FC<{ at?: number[] }> = ({ at = [0, 2, 4.1, 5.3] }) => (
  <Bg>
    <AbsoluteFill style={{ display: 'flex', flexFlow: 'row wrap', gap: 40, justifyContent: 'center', alignContent: 'center' }}>
      <Stat at={at[0]} big={<Count to={RESULTS.throughput} at={at[0]} />} label="log lines per second" note="average, ingestion path only" />
      <Stat at={at[1]} big={<><Count to={RESULTS.delay} at={at[1]} /> s</>} label="to detect a failure" note="average of 25 injected failures" />
      <Stat at={at[2]} big={<Count to={RESULTS.lost} at={at[2]} />} label="log lines lost" note="Logstash, Spark and Kafka each stopped for 30 s" />
      <Stat at={at[3]} big={<><Count to={RESULTS.answers} at={at[3]} /><span style={{ color: C.mute }}>/{RESULTS.questions}</span></>} label="copilot answers accepted" note="right cause, with real evidence" />
    </AbsoluteFill>
  </Bg>
)

/** white-green flash that hides a hard cut */
export const Flash: React.FC = () => {
  const f = useCurrentFrame()
  return <AbsoluteFill style={{ background: C.brand, opacity: interpolate(f, [0, 2, 10], [0.55, 0.35, 0], clamp) }} />
}

export const PROMO_S = 56
const CUTS: [number, number, React.FC][] = [
  [0, 8, Flood],
  [8, 4, () => <LogoBuild tag="An incident copilot for your logs" />],
  [12, 14, () => <Split />],
  [26, 6, IncidentShot],
  [32, 12, CopilotShot],
  [44, 8, () => <Numbers />],
  [52, 4, () => <LogoBuild tag="Kafka · Spark · Elasticsearch · RAG" />],
]
const SAY: [string, number][] = [['p1', 0.4], ['p2', 4.5], ['p3', 6.2], ['p4', 8.7], ['p5', 12.2], ['p6', 23.7], ['p7', 26.3], ['p8', 32.2], ['p9', 38.5], ['p10', 44.1], ['p11', 52.5]]
/** music level: steps back while somebody speaks */
export const duck = (t: number, say: [number, number][], loud: number, low: number) =>
  Math.min(loud, ...say.map(([a, b]) => interpolate(t, [a - 0.25, a, b, b + 0.5], [loud, low, low, loud], clamp)))
const SPANS = SAY.map(([k, a]) => [a, a + VOICE[k].len] as [number, number])
export const Promo: React.FC = () => (
  <AbsoluteFill style={{ background: '#000' }}>
    {CUTS.map(([at, d, S], i) => <Sequence key={i} from={s(at)} durationInFrames={s(d)}><S /></Sequence>)}
    {CUTS.slice(1).map(([at], i) => <Sequence key={i} from={s(at)} durationInFrames={12}><Flash /></Sequence>)}
    {SAY.map(([k, at]) => <Sequence key={k} from={s(at)}><Html5Audio src={staticFile(`voice/${k}.wav`)} /></Sequence>)}
    <Html5Audio src={staticFile('audio/promo.wav')} volume={(f) => duck(f / FPS, SPANS, 0.6, 0.2)} />
  </AbsoluteFill>
)
