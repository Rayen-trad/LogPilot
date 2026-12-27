import type { Take } from './ui'
import normal from '../public/takes/normal.json'
import ov from '../public/takes/outage-overview.json'
import inc from '../public/takes/outage-incidents.json'
import facts from '../public/takes/outage-facts.json'
import lines from '../public/takes/outage-lines.json'
import copilot from '../public/takes/copilot.json'
import kline from '../public/takes/kibana-line.json'
import summary from '../public/takes/summary.json'
import clear from '../public/takes/clear.json'
import fault from '../public/takes/fault.json'
import kibana from '../public/takes/kibana.json'
export const TK = { normal, ov, inc, copilot, kline, summary, clear, fault, kibana } as unknown as Record<string, Take>
export const FACTS = facts
export const LINES = lines as string[]
export const mark = (t: Take, label: string) => {
  const e = t.events.find((e) => e.label === label)
  if (!e) throw new Error(`${t.name}: no mark ${label}`)
  return e.t
}
export const box = (t: Take, label: string) => {
  const e = t.events.find((e) => e.type === 'box' && e.label === label)
  if (!e) throw new Error(`${t.name}: no box ${label}`)
  return { x: e.x!, y: e.y!, w: e.width!, h: e.height! }
}
/** Measured on Dec 9, evaluation/results/*.csv and README "Results" */
export const RESULTS = { throughput: 11076, delay: 22, lost: 0, answers: 22, questions: 25 }

import voice from './voice.json'
/** beats = second at which each sentence group starts; len = length of the take */
export const VOICE = voice as unknown as Record<string, { beats: number[]; len: number }>
