import React from 'react'
import { AbsoluteFill, Easing, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig, spring } from 'remotion'
import { loadFont as pixel } from '@remotion/google-fonts/PixelifySans'
import { loadFont as inter } from '@remotion/google-fonts/Inter'
import { loadFont as mono } from '@remotion/google-fonts/JetBrainsMono'

export const PIXEL = pixel('normal', { weights: ['500', '700'], subsets: ['latin'] }).fontFamily
export const SANS = inter('normal', { weights: ['400', '500', '600', '700'], subsets: ['latin'] }).fontFamily
export const MONO = mono('normal', { weights: ['400', '600'], subsets: ['latin'] }).fontFamily
export const C = { bg: '#070a09', ink: '#e8efec', soft: '#a3b1ab', mute: '#6b7a74', brand: '#3ddc84', deep: '#16a34a', red: '#ef4444', amber: '#f2a600' }
export const FPS = 30
export const s = (sec: number) => Math.round(sec * FPS)
export const ease = Easing.bezier(0.65, 0, 0.2, 1)
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const

export const Bg: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const f = useCurrentFrame()
  return (
    <AbsoluteFill style={{ background: C.bg, color: C.ink, fontFamily: SANS, overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: `radial-gradient(1100px 650px at ${12 + 4 * Math.sin(f / 90)}% -8%, rgba(34,197,94,.20), transparent 60%), radial-gradient(900px 600px at ${98 + 3 * Math.cos(f / 110)}% 108%, rgba(34,197,94,.14), transparent 60%)` }} />
      {children}
    </AbsoluteFill>
  )
}

export type Ev = { type: string; t: number; label?: string; x?: number; y?: number; ms?: number; from?: { x: number; y: number }; to?: { x: number; y: number }; width?: number; height?: number }
export type Take = { name: string; duration: number; startedAt: string; events: Ev[] }
/** camera keyframe: at `t` (scene seconds) look at x,y (1600x900 page coordinates) with zoom z; `d` = move length */
export type Cam = { t: number; x?: number; y?: number; z: number; d?: number }

export const camAt = (cams: Cam[], t: number) => {
  let cur = { x: cams[0]?.x ?? 800, y: cams[0]?.y ?? 450, z: cams[0]?.z ?? 1 }
  for (const c of cams.slice(1)) {
    const k = interpolate(t, [c.t, c.t + (c.d ?? 0.9)], [0, 1], { ...clamp, easing: ease })
    const n = { x: c.x ?? 800, y: c.y ?? 450, z: c.z }
    cur = { x: cur.x + (n.x - cur.x) * k, y: cur.y + (n.y - cur.y) * k, z: cur.z + (n.z - cur.z) * k }
  }
  return cur
}

/** A recorded browser take inside a window. `at(t)` time in take = from + t*rate. */
export const Screen: React.FC<{ take: Take; from?: number; rate?: number; cams?: Cam[]; w?: number; h?: number; cursor?: boolean; url?: string; bar?: boolean; style?: React.CSSProperties; children?: React.ReactNode }> = ({ take, from = 0, rate = 1, cams = [{ t: 0, z: 1 }], w = 1600, h = 900, cursor = true, url = 'localhost:4000', bar = true, style, children }) => {
  const f = useCurrentFrame()
  const t = f / FPS
  const tt = from + t * rate
  const c = camAt(cams, t)
  const base = Math.max(w / 1600, h / 900)
  const z = base * c.z
  // keep the page covering the window
  const tx = Math.min(0, Math.max(w - 1600 * z, w / 2 - c.x * z))
  const ty = Math.min(0, Math.max(h - 900 * z, h / 2 - c.y * z))
  let p = { x: 800, y: 880 }
  for (const e of take.events) {
    if (e.type !== 'move' || tt < e.t) continue
    const k = interpolate(tt, [e.t, e.t + (e.ms ?? 700) / 1000], [0, 1], { ...clamp, easing: Easing.inOut(Easing.quad) })
    p = { x: e.from!.x + (e.to!.x - e.from!.x) * k, y: e.from!.y + (e.to!.y - e.from!.y) * k }
  }
  const moved = take.events.some((e) => e.type === 'move' && tt >= e.t)
  const click = take.events.find((e) => e.type === 'click' && tt >= e.t && tt < e.t + 0.6)
  const ck = click ? (tt - click.t) / 0.6 : 0
  return (
    <div style={{ width: w, borderRadius: 22, overflow: 'hidden', border: '1px solid rgba(255,255,255,.12)', boxShadow: '0 50px 120px -30px rgba(0,0,0,.95), 0 0 90px -20px rgba(61,220,132,.22)', background: '#0b0f0d', ...style }}>
      {bar && (
        <div style={{ height: 38, display: 'flex', alignItems: 'center', gap: 9, padding: '0 16px', background: '#111614', borderBottom: '1px solid rgba(255,255,255,.07)' }}>
          {['#ff5f57', '#febc2e', '#28c840'].map((x) => <span key={x} style={{ width: 12, height: 12, borderRadius: 9, background: x }} />)}
          <span style={{ margin: '0 auto', transform: 'translateX(-30px)', fontSize: 14, color: C.mute, fontFamily: MONO }}>{url}</span>
        </div>
      )}
      <div style={{ width: w, height: h, position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', width: 1600, height: 900, transformOrigin: '0 0', transform: `translate(${tx}px,${ty}px) scale(${z})` }}>
          <OffthreadVideo muted src={staticFile(`takes/${take.name}.mp4`)} startFrom={s(from)} playbackRate={rate} style={{ width: 1600, height: 900, display: 'block' }} />
          {children}
          {cursor && moved && (
            <>
              {click && <div style={{ position: 'absolute', left: p.x - 30, top: p.y - 30, width: 60, height: 60, borderRadius: 60, border: `3px solid ${C.brand}`, opacity: 1 - ck, transform: `scale(${0.3 + ck})` }} />}
              <svg width="26" height="32" viewBox="0 0 26 32" style={{ position: 'absolute', left: p.x, top: p.y, transform: `scale(${(click && ck < 0.3 ? 0.85 : 1) * 1.1})`, transformOrigin: '0 0', filter: 'drop-shadow(0 3px 6px rgba(0,0,0,.7))' }}>
                <path d="M2 2 L2 25 L8.5 19 L12.6 28.6 L17 26.7 L12.9 17.4 L21.6 17 Z" fill="#fff" stroke="#000" strokeWidth="1.6" strokeLinejoin="round" />
              </svg>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/** glowing outline around something on the page (page coordinates) */
export const Ring: React.FC<{ x: number; y: number; w: number; h: number; at: number; color?: string }> = ({ x, y, w, h, at, color = C.brand }) => {
  const f = useCurrentFrame()
  const k = spring({ frame: f - s(at), fps: FPS, config: { damping: 14 } })
  return <div style={{ position: 'absolute', left: x - 8, top: y - 6, width: w + 16, height: h + 12, borderRadius: 12, border: `2.5px solid ${color}`, boxShadow: `0 0 28px ${color}88`, opacity: k, transform: `scale(${1.25 - 0.25 * k})` }} />
}

export const Caption: React.FC<{ text: React.ReactNode; from?: number; to?: number; y?: number; size?: number }> = ({ text, from = 0, to = 1e9, y = 56, size = 40 }) => {
  const f = useCurrentFrame()
  const t = f / FPS
  if (t < from || t > to) return null
  const k = spring({ frame: f - s(from), fps: FPS, config: { damping: 18, stiffness: 160 } })
  const o = interpolate(t, [to - 0.25, to], [1, 0], clamp)
  return (
    <div style={{ position: 'absolute', bottom: y, left: 0, right: 0, display: 'flex', justifyContent: 'center', opacity: k * o, transform: `translateY(${(1 - k) * 26}px)` }}>
      <div style={{ fontSize: size, fontWeight: 600, letterSpacing: -0.6, padding: '14px 34px', borderRadius: 999, background: 'rgba(6,10,8,.86)', border: '1px solid rgba(255,255,255,.12)', boxShadow: '0 20px 50px -15px #000', whiteSpace: 'nowrap' }}>{text}</div>
    </div>
  )
}
export const G: React.FC<{ children: React.ReactNode; c?: string }> = ({ children, c = C.brand }) => <span style={{ color: c }}>{children}</span>

export const Speed: React.FC<{ rate: number; from?: number; to?: number }> = ({ rate, from = 0, to = 1e9 }) => {
  const t = useCurrentFrame() / FPS
  if (t < from || t > to) return null
  return <div style={{ position: 'absolute', top: 34, right: 44, fontFamily: MONO, fontWeight: 600, fontSize: 24, color: C.amber, padding: '6px 16px', borderRadius: 99, border: `1px solid ${C.amber}66`, background: 'rgba(0,0,0,.75)' }}>▶▶ x{rate} speed</div>
}

export const Logo: React.FC<{ size: number }> = ({ size }) => (
  <span style={{ fontFamily: PIXEL, fontWeight: 500, fontSize: size, lineHeight: 1, letterSpacing: size * 0.02 }}>
    Log<span style={{ color: C.brand, textShadow: `0 0 ${size / 4}px rgba(61,220,132,.55)` }}>Pilot</span>
  </span>
)

export const useEnter = (delay = 0, damping = 16) => {
  const f = useCurrentFrame()
  const { fps } = useVideoConfig()
  return spring({ frame: f - s(delay), fps, config: { damping } })
}

type Enter = 'cut' | 'left' | 'right' | 'up' | 'zoom'
/** One shot of the edit. Each one comes in differently, so the picture never sits still between sentences. */
export const Shot: React.FC<{ from: number; to: number; enter?: Enter; children: React.ReactNode }> = ({ from, to, enter = 'zoom', children }) => (
  <Sequence from={s(from)} durationInFrames={Math.max(1, s(to) - s(from))}><Move enter={enter}>{children}</Move></Sequence>
)
const Move: React.FC<{ enter: Enter; children: React.ReactNode }> = ({ enter, children }) => {
  const f = useCurrentFrame()
  const k = interpolate(f, [0, 13], [0, 1], { ...clamp, easing: Easing.out(Easing.exp) })
  const d = 1 - k
  const t = { cut: 'none', left: `translateX(${-1920 * d}px)`, right: `translateX(${1920 * d}px)`, up: `translateY(${1080 * d}px)`, zoom: `scale(${1 + 0.14 * d})` }[enter]
  return <AbsoluteFill style={{ transform: t, filter: enter !== 'cut' && d > 0.02 ? `blur(${d * 14}px)` : undefined }}>{children}</AbsoluteFill>
}
