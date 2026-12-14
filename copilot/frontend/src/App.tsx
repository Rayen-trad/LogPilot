import React, { createContext, useContext, useEffect, useState } from 'react'
import { thunkActions, useAppDispatch } from 'store/provider'
import { Logo } from 'components/ui'
import { usePoll, kibanaDashboard } from 'lib/api'
import Overview from 'pages/overview'
import Incidents from 'pages/incidents'
import Pipeline from 'pages/pipeline'
import Copilot from 'pages/copilot'

const TABS = [
  { id: 'overview', label: 'Overview', kibana: 'logpilot-system-health' },
  { id: 'incidents', label: 'Incidents', kibana: 'logpilot-incidents-dashboard' },
  { id: 'pipeline', label: 'Pipeline', kibana: 'logpilot-pipeline-health' },
  { id: 'copilot', label: 'Copilot', kibana: '' },
] as const
type Tab = (typeof TABS)[number]['id']
export const RANGES = [
  { m: 15, label: '15m' },
  { m: 60, label: '1h' },
  { m: 360, label: '6h' },
  { m: 1440, label: '24h' },
]

/** Dashboard -> copilot link: any panel can ask a question and jump to the chat. */
type Nav = { ask: (q: string) => void; go: (t: Tab) => void; minutes: number }
const NavContext = createContext<Nav>({ ask: () => {}, go: () => {}, minutes: 60 })
export const useNav = () => useContext(NavContext)

const fromHash = (): Tab => {
  const h = window.location.hash.replace('#/', '') as Tab
  return TABS.some((t) => t.id === h) ? h : 'overview'
}

const App = () => {
  const dispatch = useAppDispatch()
  const [tab, setTab] = useState<Tab>(fromHash)
  const [minutes, setMinutes] = useState(60)
  const { data: inc } = usePoll<{ kpi: { open: number } }>('/dash/incidents?hours=24', 10000)
  const open = inc?.kpi.open ?? 0

  useEffect(() => {
    const on = () => setTab(fromHash())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  useEffect(() => {
    document.title = open ? `(${open}) LogPilot` : 'LogPilot'
  }, [open])

  const go = (t: Tab) => {
    window.location.hash = `#/${t}`
    setTab(t)
    window.scrollTo({ top: 0 })
  }
  const ask = (q: string) => {
    dispatch(thunkActions.search(q))
    go('copilot')
  }
  const current = TABS.find((t) => t.id === tab)!

  return (
    <NavContext.Provider value={{ ask, go, minutes }}>
      <div className="mx-auto max-w-[1440px] px-5 pb-10 pt-5">
        <nav className="card mb-6 flex flex-wrap items-center gap-4 !py-3">
          <button onClick={() => go('overview')} className="pl-1" aria-label="LogPilot home">
            <Logo />
          </button>
          <div className="mx-auto flex flex-wrap gap-2">
            {TABS.map((t) => (
              <button key={t.id} onClick={() => go(t.id)} className={`pill ${tab === t.id ? 'pill-active' : ''}`}>
                {t.label}
                {t.id === 'incidents' && open > 0 && (
                  <span className="ml-2 rounded-full bg-red-500 px-1.5 text-[11px] font-semibold text-white">{open}</span>
                )}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            {tab !== 'copilot' && (
              <div className="flex rounded-full border border-white/10 bg-white/[0.03] p-0.5">
                {RANGES.map((r) => (
                  <button
                    key={r.m}
                    onClick={() => setMinutes(r.m)}
                    className={`rounded-full px-2.5 py-1 text-xs ${minutes === r.m ? 'bg-white/15 text-ink' : 'text-ink-mute hover:text-ink'}`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            )}
            {current.kibana && (
              <a
                className="btn"
                href={kibanaDashboard(current.kibana, tab === 'incidents' ? Math.max(minutes, 1440) : minutes)}
                target="_blank"
                rel="noreferrer"
                title="Same panels in Kibana, with filters and drill-down"
              >
                Kibana ↗
              </a>
            )}
            <span
              className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs ${
                open ? 'border-red-500/40 bg-red-500/10 text-red-300' : 'border-brand/30 bg-brand/10 text-brand'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${open ? 'animate-pulse bg-red-400' : 'bg-brand'}`} />
              {open ? `${open} open incident${open > 1 ? 's' : ''}` : 'All systems normal'}
            </span>
          </div>
        </nav>

        {tab === 'overview' && <Overview />}
        {tab === 'incidents' && <Incidents />}
        {tab === 'pipeline' && <Pipeline />}
        {tab === 'copilot' && <Copilot />}
      </div>
    </NavContext.Provider>
  )
}

export default App
