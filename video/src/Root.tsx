import React from 'react'
import { AbsoluteFill, Composition, Sequence } from 'remotion'
import { FPS, s } from './ui'
import { PROMO_S, Promo } from './Promo'
import { FULL_S, Full } from './Full'

const Film: React.FC = () => <AbsoluteFill><Sequence durationInFrames={s(PROMO_S)}><Promo /></Sequence><Sequence from={s(PROMO_S)}><Full /></Sequence></AbsoluteFill>
const base = { fps: FPS, width: 1920, height: 1080 }
export const Root: React.FC = () => (
  <>
    <Composition id="LogPilot" component={Film} durationInFrames={s(PROMO_S + FULL_S)} {...base} />
    <Composition id="Promo" component={Promo} durationInFrames={s(PROMO_S)} {...base} />
    <Composition id="Full" component={Full} durationInFrames={s(FULL_S)} {...base} />
  </>
)
