import React from 'react'
import { AbsoluteFill } from 'remotion'
import { Bg, C, G, Logo, MONO } from './ui'
import { LINES } from './data'

// LinkedIn and YouTube put a play button in the centre and the length bottom right: keep both spots free.
const err = LINES.filter((l) => / ERROR /.test(l)).slice(0, 24)
const HOT = 6
const cause = err.findIndex((l, i) => i >= HOT && / payments /.test(l) && /timed out/.test(l))
export const Thumb: React.FC = () => (
  <Bg>
    <AbsoluteFill style={{ transform: 'rotate(-4deg) scale(1.12)' }}>
      {err.map((l, i) => {
        const hot = i === cause
        return <div key={i} style={{ position: 'absolute', left: hot ? 1010 : 1040, top: i * 52 - 40, fontFamily: MONO, fontSize: hot ? 34 : 30, fontWeight: 600, whiteSpace: 'pre', color: hot ? '#04140a' : '#ff5d5d', opacity: hot ? 1 : 0.6, background: hot ? C.brand : 'none', padding: hot ? '6px 30px' : 0, marginTop: hot ? -8 : 0, borderRadius: 16, boxShadow: hot ? `0 0 90px ${C.brand}` : 'none', zIndex: hot ? 2 : 0 }}>{l.slice(20)}</div>
      })}
    </AbsoluteFill>
    <AbsoluteFill style={{ background: 'linear-gradient(90deg, #070a09 48%, rgba(7,10,9,0) 58%)' }} />
    <div style={{ position: 'absolute', left: 100, top: 70 }}><Logo size={120} /></div>
    <div style={{ position: 'absolute', left: 100, top: 290, fontSize: 112, fontWeight: 700, letterSpacing: -6 }}>My shop <G c={C.red}>broke.</G></div>
    <div style={{ position: 'absolute', left: 88, top: 425, fontSize: 350, fontWeight: 700, letterSpacing: -22, lineHeight: 1.1, color: C.brand, textShadow: `0 0 120px ${C.brand}66` }}>9.5 s</div>
    <div style={{ position: 'absolute', left: 100, top: 800, fontSize: 104, fontWeight: 700, letterSpacing: -4 }}>to catch it.</div>
  </Bg>
)
