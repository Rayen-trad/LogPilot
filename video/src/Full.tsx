import React from 'react'
import { AbsoluteFill, Html5Audio, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion'
import { Bg, C, Caption, FPS, G, MONO, Ring, Screen, Shot, Speed, camAt, clamp, s, useEnter, type Cam } from './ui'
import { FACTS, LINES, TK, VOICE, box, mark } from './data'
import { Count, Flash, LogoBuild, Numbers, Split, duck } from './Promo'

// The voice leads: every time below comes from the beats measured in the recordings (src/voice.json).
const B = (c: number) => VOICE[`c${c}`].beats
const L = (c: number) => VOICE[`c${c}`].len + 0.3
const Win: React.FC<{ children: React.ReactNode }> = ({ children }) => <div style={{ position: 'absolute', left: 160, top: 50 }}>{children}</div>
const TITLE = 1.5
const LEAD = 1.15 // the scene and the voice start here, while the title leaves

const Title: React.FC<{ n: number; name: string }> = ({ n, name }) => {
  const f = useCurrentFrame(), t = f / FPS
  const k = useEnter(0, 20)
  const out = interpolate(t, [LEAD, TITLE], [0, 1], clamp)
  return (
    <AbsoluteFill style={{ opacity: 1 - out, transform: `scale(${1 + out * 0.25})` }}>
      <Bg>
        <AbsoluteFill style={{ justifyContent: 'center', paddingLeft: 200 }}>
          <div style={{ fontFamily: MONO, fontSize: 34, color: C.brand, opacity: k }}>0{n}</div>
          <div style={{ fontSize: 118, fontWeight: 700, letterSpacing: -5, transform: `translateX(${(1 - k) * -120}px)`, opacity: k }}>{name}</div>
          <div style={{ height: 5, width: 640 * k, background: C.brand, borderRadius: 9, marginTop: 26, boxShadow: `0 0 30px ${C.brand}` }} />
        </AbsoluteFill>
      </Bg>
    </AbsoluteFill>
  )
}

// ---- 1 architecture: the camera walks along the pipeline with the voice
type N = [string, string, number, number, number] // name, role, x, y, appears at
const b1 = B(1)
const NODES: N[] = [
  ['Log files', 'shop + Loghub', 60, 250, 0.3], ['Filebeat', 'collects', 420, 250, b1[1]], ['Kafka', 'buffers', 780, 250, b1[1] + 3.2], ['Logstash', 'parses', 1140, 250, b1[3]], ['Elasticsearch', 'stores', 1500, 250, b1[4]],
  ['Spark', 'detects', 780, 560, b1[5] + 1.6], ['Incident manager', 'groups', 1140, 560, b1[6] + 1.8], ['Redis', 'live state', 1500, 560, b1[7]],
  ['RAG indexer', 'embeds', 420, 560, b1[8]], ['Copilot', 'answers with sources', 1140, 830, b1[9]],
]
const NW = 300, NH = 130
const EDGES: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 4], [2, 5], [5, 6], [6, 7], [2, 8], [4, 9], [7, 9]]
const at = (n: number, t: number, z = 1.75): Cam => ({ t, x: NODES[n][2] + NW / 2, y: NODES[n][3] + NH / 2, z, d: 0.9 })
const WALK: Cam[] = [{ t: 0, x: 210, y: 315, z: 2.1 }, at(1, b1[1] - 0.2), at(2, b1[1] + 3), at(2, b1[2], 2.1), at(3, b1[3] - 0.2), at(4, b1[4] - 0.2), at(5, b1[5] + 1.3), at(6, b1[6] + 1.5), at(7, b1[7] - 0.2), at(8, b1[8] - 0.2), { t: b1[9] - 0.2, x: 960, y: 540, z: 1, d: 1.3 }]
const Architecture: React.FC = () => {
  const t = useCurrentFrame() / FPS
  const c = camAt(WALK, t)
  const first = Math.floor(t * 9)
  return (
    <Bg>
      <div style={{ position: 'absolute', left: 60, top: -(t * 9 - first) * 38, fontFamily: MONO, fontSize: 23, lineHeight: '38px', whiteSpace: 'pre', opacity: interpolate(t, [0, 0.6, b1[1] - 0.6, b1[1]], [0, 0.34, 0.34, 0], clamp) }}>
        {LINES.slice(first, first + 30).map((l, i) => <div key={first + i} style={{ color: / ERROR /.test(l) ? C.red : C.soft }}>{l}</div>)}
      </div>
      <AbsoluteFill style={{ transformOrigin: '0 0', transform: `translate(${960 - c.x * c.z}px,${540 - c.y * c.z}px) scale(${c.z})` }}>
        <svg width={1920} height={1080} style={{ position: 'absolute', overflow: 'visible' }}>
          {EDGES.map(([a, b], i) => {
            const A = NODES[a], Z = NODES[b], from = Math.max(A[4], Z[4]) + 0.15
            const k = interpolate(t, [from, from + 0.5], [0, 1], clamp)
            let [x1, y1, x2, y2] = [A[2] + NW / 2, A[3] + NH / 2, Z[2] + NW / 2, Z[3] + NH / 2]
            if (a === 4) { x1 = A[2] + NW; x2 = Z[2] + NW }
            const d = a === 4 ? `M${x1} ${y1} H1880 V${y2} H${x2}` : a === 7 ? `M${x1} ${y1} V${y2 - 25} H${x2}` : a === 2 && b === 8 ? `M${x1 - 80} ${y1} V${y1 + 155} H${x2} V${y2}` : `M${x1} ${y1} L${x2} ${y2}`
            return (
              <g key={i} opacity={k}>
                <path d={d} fill="none" stroke="rgba(61,220,132,.35)" strokeWidth={3} />
                <path d={d} fill="none" stroke={C.brand} strokeWidth={5} strokeLinecap="round" strokeDasharray="2 46" strokeDashoffset={-t * 150} />
              </g>
            )
          })}
        </svg>
        {NODES.map(([name, role, x, y, from], i) => {
          const k = interpolate(t, [from, from + 0.35], [0, 1], clamp)
          const next = NODES.map((n) => n[4]).filter((n) => n > from + 0.1).sort((p, q) => p - q)[0] ?? 1e9
          const hot = t > from && (t < next || i === 9)
          return (
            <div key={name} style={{ position: 'absolute', left: x, top: y, width: NW, height: NH, boxSizing: 'border-box', borderRadius: 26, background: '#0f1512', border: `2px solid ${hot ? C.brand : 'rgba(255,255,255,.14)'}`, boxShadow: hot ? `0 0 60px -10px ${C.brand}` : 'none', opacity: k, transform: `scale(${0.6 + 0.4 * k})`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
              <div style={{ fontSize: 32, fontWeight: 700 }}>{name}</div><div style={{ fontSize: 21, color: C.soft, marginTop: 4 }}>{role}</div>
            </div>
          )
        })}
      </AbsoluteFill>
      <Caption from={b1[2] + 0.2} to={b1[3] - 0.2} text={<>If something stops, <G>the lines wait here</G></>} />
      <Caption from={b1[6] + 0.3} to={b1[7] - 0.2} text={<>Dozens of alerts, <G>one incident</G></>} />
    </Bg>
  )
}

// ---- 2 normal traffic
const Normal: React.FC = () => {
  const b = B(2)
  const rate = Math.min(1, (mark(TK.normal, 'pipeline') - 0.9) / L(2))
  return (
    <Bg>
      <Win><Screen take={TK.normal} rate={rate} cams={[{ t: 0, z: 1 }, { t: 2.2, x: 470, y: 180, z: 1.8 }, { t: b[1], x: 440, y: 790, z: 1.7 }, { t: b[1] + 2.4, x: 1150, y: 790, z: 1.7 }, { t: b[2], z: 1, d: 1.2 }]} /></Win>
      <Caption from={0.8} to={b[1] - 0.2} text={<>4 services, 10 customers, <G>0 errors</G></>} />
      <Caption from={b[2] + 1.2} to={L(2)} text={<>A bit <G c={C.amber}>too calm</G>...</>} />
    </Bg>
  )
}

// ---- 3 failure
const Box: React.FC<{ x: number; y: number; name: string; note: string; color: string; at: number; big?: number }> = ({ x, y, name, note, color, at, big }) => {
  const f = useCurrentFrame(), k = useEnter(at, 13), b = useEnter(big ?? 999, 11)
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: 400, height: 190, borderRadius: 34, background: '#0f1512', border: `3px solid ${color}`, boxShadow: `0 0 ${60 + b * 60 + 12 * Math.sin(f / 6)}px -12px ${color}`, opacity: k, transform: `scale(${0.7 + 0.3 * k + 0.12 * b})`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ fontSize: 44, fontWeight: 700 }}>{name}</div><div style={{ fontSize: 26, color, marginTop: 8, fontFamily: MONO }}>{note}</div>
    </div>
  )
}
const Chain: React.FC<{ d: number }> = ({ d }) => {
  const t = useCurrentFrame() / FPS
  const T = [0.2, 0.42, 0.55, 0.74].map((x) => x * d) // gateway, orders, payments, the healthy one
  const line = (from: number, p: string) => { const k = interpolate(t, [from, from + 0.4], [0, 1], clamp); return <path d={p} fill="none" stroke={C.soft} strokeWidth={5} strokeDasharray="14 12" strokeDashoffset={-t * 40} opacity={k} /> }
  return (
    <Bg>
      <div style={{ position: 'absolute', left: 130, top: 110, fontSize: 66, fontWeight: 700, letterSpacing: -2 }}>Who depends on whom?</div>
      <svg width={1920} height={1080} style={{ position: 'absolute' }}>{line(T[1], 'M530 545 H760')}{line(T[2], 'M1160 525 L1390 425')}{line(T[3], 'M1160 565 L1390 725')}</svg>
      <Box x={130} y={450} name="api-gateway" note="failing" color={C.red} at={T[0]} />
      <Box x={760} y={450} name="orders" note="failing" color={C.red} at={T[1]} />
      <Box x={1390} y={320} name="payments" note={t > T[3] + 0.8 ? 'origin' : 'failing'} color={C.red} at={T[2]} big={T[3] + 0.8} />
      <Box x={1390} y={640} name="inventory" note="healthy" color={C.brand} at={T[3]} />
    </Bg>
  )
}
const Failure: React.FC = () => {
  const b = B(3), row = box(TK.inc, 'row'), org = box(TK.inc, 'origin')
  const runAt = Math.max(1.6, b[3] - 0.3 - FACTS.delay_s) // the incident opens, in real time, right when the voice says so
  return (
    <>
      <Shot from={0} to={b[4]} enter="cut"><Split typeAt={runAt - 1.7} runAt={runAt} /></Shot>
      <Sequence from={s(b[3])} durationInFrames={12}><Flash /></Sequence>
      <Shot from={b[4]} to={b[5]} enter="right">
        <Bg>
          <Win>
            <Screen take={TK.inc} from={mark(TK.inc, 'incident-visible')} cams={[{ t: 0, z: 1 }, { t: 1, x: 520, y: row.y + 20, z: 1.9 }]}><Ring x={row.x} y={row.y} w={row.w} h={row.h} at={1.8} color={C.red} /></Screen>
          </Win>
          <Caption from={2.2} text={<>Three services, <G>one incident</G></>} />
        </Bg>
      </Shot>
      <Shot from={b[5]} to={b[6]} enter="up"><Chain d={b[6] - b[5]} /></Shot>
      <Shot from={b[6]} to={L(3) + 1}>
        <Bg>
          <Win><Screen take={TK.inc} from={mark(TK.inc, 'incident-visible') + 6} cams={[{ t: 0, x: org.x + 170, y: row.y + 20, z: 2.2 }, { t: 0.2, x: org.x + 170, y: row.y + 20, z: 2.9, d: 1.8 }]}><Ring x={org.x - 2} y={org.y + 9} w={105} h={org.h - 18} at={0.3} /></Screen></Win>
          <Caption from={0.3} text={<>Origin: <G>{FACTS.origin}</G></>} />
        </Bg>
      </Shot>
    </>
  )
}

// ---- 4 investigation
const Chips: React.FC<{ items: [string, number][] }> = ({ items }) => {
  const f = useCurrentFrame()
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 64, display: 'flex', gap: 26, justifyContent: 'center' }}>
      {items.map(([x, at]) => { const k = interpolate(f, [s(at), s(at) + 9], [0, 1], clamp); return <div key={x} style={{ fontSize: 38, fontWeight: 600, padding: '14px 34px', borderRadius: 99, background: 'rgba(6,10,8,.92)', border: `2px solid ${C.brand}`, boxShadow: `0 0 40px -10px ${C.brand}`, opacity: k, transform: `translateY(${(1 - k) * 60}px)` }}>{x}</div> })}
    </div>
  )
}
const Investigate: React.FC = () => {
  const T = TK.copilot, b = B(4), card = box(T, 'card')
  const typing = mark(T, 'typing'), sent = mark(T, 'sent'), first = mark(T, 'first-token'), cited = mark(T, 'cited')
  const typeRate = Math.round(((sent - typing + 0.6) / b[1]) * 10) / 10
  const row = TK.kline.events.find((e) => e.type === 'move')?.to
  const d1 = b[2] - b[1], click = cited - 0.15
  return (
    <>
      <Shot from={0} to={b[1]} enter="cut"><Bg><Win><Screen take={T} from={typing - 0.3} rate={typeRate} cams={[{ t: 0, z: 1.2 }, { t: 0.1, x: 800, y: 480, z: 1.7, d: 2 }]} /></Win><Speed rate={typeRate} /></Bg></Shot>
      <Shot from={b[1]} to={b[2]}>
        <Bg>
          <Win><Screen take={T} from={sent + 0.2} rate={Math.min(1, (first - sent - 0.3) / d1)} cams={[{ t: 0, z: 1 }, { t: 1.2, x: 1300, y: 420, z: 1.6, d: 2.5 }]} /></Win>
          <Chips items={[['keywords', d1 * 0.3], ['meaning', d1 * 0.47], ['open incidents', d1 * 0.7]]} />
        </Bg>
      </Shot>
      <Shot from={b[2]} to={b[3]} enter="left">
        <Bg><Win><Screen take={T} from={first - 0.1} cams={[{ t: 0, x: 560, y: 330, z: 1.5 }, { t: 3, x: 560, y: 520, z: 1.35, d: 4 }]} /></Win><Caption from={2.6} text={<>One rule: <G>only what was found</G></>} /></Bg>
      </Shot>
      <Shot from={b[3]} to={b[4]}>
        <Bg>
          <Win><Screen take={T} from={click - 3.2} cams={[{ t: 0, x: 560, y: 420, z: 1.7 }, { t: 3.3, x: card.x + card.w / 2, y: card.y + card.h / 2, z: 2.1, d: 0.7 }]}><Ring x={card.x} y={card.y} w={card.w} h={card.h} at={4.1} /></Screen></Win>
          <Caption from={0.6} to={3.2} text={<>Every number is a <G>receipt</G></>} />
        </Bg>
      </Shot>
      <Shot from={b[4]} to={b[5]} enter="right">
        <Bg><Win><Screen take={TK.kline} url="localhost:5601 · Kibana" from={0.4} rate={Math.min(1, 5.4 / (b[5] - b[4]))} cams={[{ t: 0, z: 1 }, { t: 1, x: 850, y: row?.y ?? 500, z: 1.5 }]} /></Win><Caption from={1.4} text={<>The <G>original lines</G></>} /></Bg>
      </Shot>
      <Shot from={b[5]} to={L(4) + 1} enter="up">
        <Bg>
          <div style={{ position: 'absolute', left: 40, top: 90 }}><Screen take={T} from={T.duration - 4} w={910} h={800} cursor={false} cams={[{ t: 0, x: 540, y: 420, z: 1.15 }]} /></div>
          <div style={{ position: 'absolute', left: 970, top: 90 }}><Screen take={TK.kline} url="localhost:5601 · Kibana" from={1} w={910} h={800} cursor={false} cams={[{ t: 0, x: 900, y: 600, z: 1.15 }]} /></div>
          <Caption from={1.2} size={52} text={<>Don't trust it. <G>Check it.</G></>} />
        </Bg>
      </Shot>
    </>
  )
}

// ---- 5 summary
const Summary: React.FC = () => {
  const T = TK.summary, b = B(5), ans = mark(T, 'answered')
  return (
    <>
      <Shot from={0} to={b[2]} enter="cut"><Bg><Win><Screen take={T} cams={[{ t: 0, z: 1 }, { t: 2.4, x: 1200, y: 380, z: 1.9, d: 1.6 }]} /></Win></Bg></Shot>
      <Shot from={b[2]} to={b[3]}>
        <Bg><Win><Screen take={T} from={ans - (b[3] - b[2]) - 0.3} cams={[{ t: 0, x: 560, y: 380, z: 1.45 }, { t: 2, x: 560, y: 560, z: 1.3, d: 3 }]} /></Win>
          <Chips items={[['what', 0.4], ['when', 1.2], ['who', 2.3], ['where from', 3.2], ['proof', 4.6]]} /></Bg>
      </Shot>
      <Shot from={b[3]} to={L(5) + 1} enter="up"><Bg><Win><Screen take={T} from={ans + 6} cams={[{ t: 0, z: 1.25 }, { t: 0.1, z: 1, d: 2 }]} /></Win><Caption from={1.2} text={<>A first draft, <G>with evidence</G></>} /></Bg></Shot>
    </>
  )
}

// ---- 6 closing
const Closing: React.FC = () => {
  const T = TK.clear, b = B(6), from = mark(T, 'cleared') - 0.8, rate = Math.round((mark(T, 'closed') - from) / b[1])
  return (
    <>
      <Shot from={0} to={b[1]} enter="cut"><Bg><Win><Screen take={T} from={from} rate={rate} cams={[{ t: 0, z: 1 }, { t: 1, x: 560, y: 370, z: 1.45 }]} /></Win><Speed rate={rate} /><Caption from={2} text={<>Waiting for <G>a few quiet minutes</G></>} /></Bg></Shot>
      <Shot from={b[1]} to={L(6) + 1}><Bg><Win><Screen take={T} from={mark(T, 'closed') + 0.2} cams={[{ t: 0, x: 560, y: 370, z: 1.45 }, { t: 0.1, x: 440, y: 385, z: 2.4, d: 1.4 }]} /></Win><Caption from={0.3} text={<>Incident <G>closed</G></>} /></Bg></Shot>
    </>
  )
}

// ---- 7 crash recovery
const Proof: React.FC<{ d: number }> = ({ d }) => {
  const t = useCurrentFrame() / FPS
  const side = (label: string, at: number, x: number) => { const k = interpolate(t, [at, at + 0.4], [0, 1], clamp); return <div style={{ position: 'absolute', left: x, top: 420, width: 760, textAlign: 'center', opacity: k }}><div style={{ fontSize: 150, fontWeight: 700, letterSpacing: -7, color: C.brand }}><Count to={200000} at={at} dur={0.9} /></div><div style={{ fontSize: 38, color: C.soft }}>{label}</div></div> }
  return (
    <Bg>
      <div style={{ position: 'absolute', top: 170, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 34 }}>
        {['Logstash', 'Spark', 'Kafka'].map((x, i) => { const at = d * (0.2 + i * 0.08), k = interpolate(t, [at, at + 0.3], [0, 1], clamp); return <div key={x} style={{ fontSize: 42, fontWeight: 600, padding: '18px 44px', borderRadius: 99, border: `2px solid ${C.red}`, color: C.ink, opacity: k, transform: `scale(${1.4 - 0.4 * k})` }}>{x} <span style={{ color: C.red, fontFamily: MONO, fontSize: 30 }}>stopped 30 s</span></div> })}
      </div>
      {side('lines in', d * 0.45, 130)}
      <div style={{ position: 'absolute', left: 910, top: 470, fontSize: 90, color: C.mute, opacity: t > d * 0.5 ? 1 : 0 }}>→</div>
      {side('lines out', d * 0.56, 1030)}
      <Caption from={d * 0.7} size={46} y={150} text={<>0 lost, <G>0 duplicated</G></>} />
    </Bg>
  )
}
const Crash: React.FC = () => {
  const T = TK.fault, b = B(7), stop = mark(T, 'stopped'), start = mark(T, 'started')
  const r1 = Math.round((start - stop) / (b[2] - b[1])), r2 = Math.round(80 / (b[3] - b[2])), r3 = Math.round(62 / (b[4] - b[3]))
  const Tag: React.FC<{ down?: boolean }> = ({ down }) => <div style={{ position: 'absolute', left: 44, top: 34, fontFamily: MONO, fontWeight: 600, fontSize: 26, padding: '6px 18px', borderRadius: 99, background: 'rgba(0,0,0,.8)', color: down ? C.red : C.brand, border: `1px solid ${down ? C.red : C.brand}88` }}>Logstash {down ? 'STOPPED' : 'running'}</div>
  return (
    <>
      <Shot from={0} to={b[1]} enter="cut"><Bg><Win><Screen take={T} from={1} cams={[{ t: 0, z: 1 }, { t: 0.6, x: 700, y: 140, z: 1.5, d: 2.5 }]} /></Win><Tag /></Bg></Shot>
      <Shot from={b[1]} to={b[2]}><Bg><Win><Screen take={T} from={stop} rate={r1} cams={[{ t: 0, x: 560, y: 420, z: 1.25 }, { t: 1, x: 460, y: 470, z: 1.7, d: 3 }]} /></Win><Tag down /><Speed rate={r1} /><Caption from={2.4} text={<>Kafka <G>keeps the lines</G></>} /></Bg></Shot>
      <Shot from={b[2]} to={b[3]} enter="left"><Bg><Win><Screen take={T} from={start} rate={r2} cams={[{ t: 0, x: 460, y: 470, z: 1.5 }]} /></Win><Tag /><Speed rate={r2} /><Caption from={0.4} text={<>Picks up <G>where it stopped</G></>} /></Bg></Shot>
      <Shot from={b[3]} to={b[4]}><Bg><Win><Screen take={T} from={T.duration - 63} rate={r3} cams={[{ t: 0, x: 1155, y: 480, z: 1.6 }, { t: 0.2, x: 1155, y: 480, z: 2, d: 5 }]} /></Win><Tag /><Speed rate={r3} /></Bg></Shot>
      <Shot from={b[4]} to={L(7) + 1} enter="up"><Proof d={L(7) - b[4]} /></Shot>
    </>
  )
}

// ---- 8 results
const ROWS: [string, string, string, string][] = [
  ['Ingestion', '5,000+ lines/s', '11,076 lines/s', 'ok'], ['Everything running', '', 'about 4,000 lines/s', 'mid'], ['Scaling, 1 to 3 Logstash', 'close to linear', 'not reached on one laptop', 'no'],
  ['Freshness', 'under 5 s', '1.4 s average', 'ok'], ['Detection delay', 'under 90 s', '22 s average, 76 s max', 'ok'], ['HDFS detection, F1', '0.79 published', '0.77', 'ok'], ['Crash recovery', '0 lost', '0 lost, 0 duplicated', 'ok'], ['Copilot answers', '80%', '22 of 25 (88%)', 'ok'],
]
const Table: React.FC<{ at: number[] }> = ({ at }) => {
  const t = useCurrentFrame() / FPS
  return (
    <Bg>
      <div style={{ position: 'absolute', left: 170, top: 80, fontSize: 60, fontWeight: 700, letterSpacing: -2 }}>Targets and measurements</div>
      <div style={{ position: 'absolute', left: 170, right: 170, top: 190 }}>
        {ROWS.map(([a, b, c, st], i) => {
          const k = interpolate(t, [at[i], at[i] + 0.35], [0, 1], clamp)
          const hot = t >= at[i] && t < (at[i + 1] ?? 1e9) && (i === 1 || i === 2)
          const col = st === 'ok' ? C.brand : st === 'mid' ? C.amber : C.red
          return (
            <div key={a} style={{ display: 'grid', gridTemplateColumns: '560px 420px 1fr 60px', alignItems: 'center', height: 88, padding: '0 24px', margin: '0 -24px', borderRadius: hot ? 20 : 0, background: hot ? `${col}1c` : 'none', borderTop: '1px solid rgba(255,255,255,.09)', fontSize: 34, opacity: k, transform: `translateX(${(1 - k) * -80}px)` }}>
              <b style={{ fontWeight: 600 }}>{a}</b><span style={{ color: C.mute, fontSize: 29 }}>{b}</span><span style={{ color: col, fontWeight: 600 }}>{c}</span><span style={{ color: col, fontSize: 38 }}>{st === 'ok' ? '✓' : st === 'mid' ? '!' : '✕'}</span>
            </div>
          )
        })}
      </div>
    </Bg>
  )
}
const Results: React.FC = () => {
  const b = B(8)
  return (
    <>
      <Shot from={0} to={b[4]} enter="cut"><Numbers at={[1.6, b[1], b[2], b[3]]} /></Shot>
      <Shot from={b[4]} to={L(8) + 1} enter="right"><Table at={[0.2, 1.4, b[5] - b[4], ...[0, 1, 2, 3, 4].map((i) => b[6] - b[4] + i * 0.25)]} /></Shot>
    </>
  )
}

const S_: [string, React.FC][] = [['How it works', Architecture], ['A normal day', Normal], ['Something breaks', Failure], ['Asking the copilot', Investigate], ['The summary', Summary], ['Back to normal', Closing], ['What if LogPilot breaks?', Crash], ['The results', Results]]
export const CHAPTERS = S_.map(([name, S], i) => ({ name, S, d: L(i + 1) }))
export const OUTRO_S = VOICE.c9.len + 3
export const chapterStart = (i: number) => CHAPTERS.slice(0, i).reduce((a, c) => a + c.d + LEAD, 0)
export const FULL_S = chapterStart(CHAPTERS.length) + OUTRO_S
const SPANS: [number, number][] = [...CHAPTERS.map((c, i) => [chapterStart(i) + LEAD, chapterStart(i) + LEAD + c.d - 0.3] as [number, number]), [FULL_S - OUTRO_S + 0.6, FULL_S - 2.4]]

export const Full: React.FC = () => {
  const f = useCurrentFrame()
  const end = s(FULL_S)
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      {CHAPTERS.map((c, i) => {
        const at = chapterStart(i)
        return (
          <React.Fragment key={c.name}>
            <Sequence from={s(at + LEAD)} durationInFrames={s(c.d) + 2} name={c.name}><c.S /></Sequence>
            <Sequence from={s(at)} durationInFrames={s(TITLE)}><Title n={i + 1} name={c.name} /></Sequence>
            <Sequence from={s(at)} durationInFrames={21}><Html5Audio src={staticFile('audio/whoosh.wav')} volume={0.4} /></Sequence>
            <Sequence from={s(at + LEAD)}><Html5Audio src={staticFile(`voice/c${i + 1}.wav`)} /></Sequence>
          </React.Fragment>
        )
      })}
      <Sequence from={s(FULL_S - OUTRO_S)}><LogoBuild tag="Rayen Trad · Big Data Frameworks · 2026" /></Sequence>
      <Sequence from={s(FULL_S - OUTRO_S + 0.6)}><Html5Audio src={staticFile('voice/c9.wav')} /></Sequence>
      <Html5Audio loop src={staticFile('audio/bed.wav')} volume={(x) => duck(x / FPS, SPANS, 0.4, 0.15) * interpolate(x, [end - 60, end], [1, 0], clamp)} />
      <div style={{ position: 'absolute', left: 0, bottom: 0, height: 5, width: `${(f / end) * 100}%`, background: C.brand }} />
    </AbsoluteFill>
  )
}
