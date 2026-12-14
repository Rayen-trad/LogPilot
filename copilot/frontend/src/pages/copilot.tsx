import React, { useEffect, useMemo, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { AppStatus, thunkActions, useAppDispatch, useAppSelector } from 'store/provider'
import { useNav } from 'App'
import { usePoll } from 'lib/api'
import { Orb, ServiceTag, LevelTag, Status } from 'components/ui'
import { postmortem } from 'pages/incidents'
import { SERVICE_COLOR } from 'lib/theme'
import { ChatMessageType, SourceType } from 'types'

const QUESTIONS = [
  'Is anything broken right now?',
  'Why are checkouts failing in the last 15 minutes?',
  'Which service had the most errors in the last hour?',
  'Which SSH users and IPs had failed logins?',
]

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** "[payments ERROR 12-14 14:37]" or "【...】" (gpt-oss style) in the answer -> a link the renderer turns into a chip. */
const linkCitations = (text: string, sources: SourceType[]) => {
  let out = text
  sources.forEach((s, i) => {
    out = out.replace(new RegExp(`\\s?(?:\\[|【)${escapeRe(s.name)}(?:\\]|】)(?!\\()`, 'g'), ` [${i + 1}](#cite-${i})`)
  })
  return out
}

const kindOf = (s: SourceType) => (s.icon || '').replace(/^active /, '').trim() || 'evidence'

export default function Copilot() {
  const dispatch = useAppDispatch()
  const status = useAppSelector((s) => s.status)
  const conversation = useAppSelector((s) => s.conversation)
  const sources = useAppSelector((s) => s.sources)
  const [focus, setFocus] = useState<number | null>(null)
  const idle = status === AppStatus.Idle && conversation.length === 0

  const send = (q: string) => {
    if (!q.trim()) return
    if (conversation.length === 0) dispatch(thunkActions.search(q))
    else dispatch(thunkActions.askQuestion(q))
  }

  return idle ? (
    <Welcome onAsk={send} />
  ) : (
    <div className="grid grid-cols-12 gap-5">
      <section className="col-span-12 flex min-h-[calc(100vh-150px)] flex-col lg:col-span-8">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Orb size={26} busy={status === AppStatus.StreamingMessage} />
            <span className="text-sm text-ink-soft">
              {status === AppStatus.StreamingMessage ? 'Investigating…' : 'LogPilot copilot'}
            </span>
          </div>
          <button className="btn" onClick={() => dispatch({ type: 'global/reset' })}>
            + New investigation
          </button>
        </div>
        <Thread messages={conversation} sources={sources} streaming={status === AppStatus.StreamingMessage} onCite={setFocus} />
        <Composer
          busy={status === AppStatus.StreamingMessage}
          onSend={send}
          onStop={() => dispatch(thunkActions.abortRequest())}
          error={status === AppStatus.Error}
        />
      </section>
      <aside className="col-span-12 lg:col-span-4">
        <Evidence sources={sources} focus={focus} />
      </aside>
    </div>
  )
}

function Welcome({ onAsk }: { onAsk: (q: string) => void }) {
  const { data } = usePoll<{ rows: { incident_id: string; status: string; origin: string; services: string[] }[] }>(
    '/dash/incidents?hours=24',
  )
  const incidents = (data?.rows ?? []).slice(0, 4)
  return (
    <div className="relative mx-auto flex max-w-4xl flex-col items-center pt-10 text-center">
      <div className="pointer-events-none absolute top-0 h-72 w-72 rounded-full bg-brand/20 blur-[90px]" />
      <Orb size={110} />
      <h1 className="mt-8 text-5xl font-semibold tracking-tight text-white">What are we investigating today?</h1>
      <p className="mt-3 text-ink-soft">Ask about incidents, errors or logs. Every answer cites the evidence it used.</p>
      <div className="mt-8 w-full">
        <Composer busy={false} onSend={onAsk} big />
      </div>

      <div className="mt-8 grid w-full grid-cols-1 gap-3 text-left sm:grid-cols-2 lg:grid-cols-4">
        {incidents.map((i) => (
          <button
            key={i.incident_id}
            onClick={() => onAsk(postmortem(i.incident_id))}
            className={`card group !p-4 text-left transition hover:-translate-y-0.5 ${i.status === 'open' ? '!border-red-500/30' : ''}`}
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="font-mono text-xs text-ink">{i.incident_id}</span>
              <Status status={i.status} />
            </div>
            <p className="text-sm text-ink">Summarize this incident</p>
            <p className="mt-1 text-xs text-ink-mute">started in {i.origin}</p>
          </button>
        ))}
        {QUESTIONS.slice(0, Math.max(0, 4 - incidents.length)).map((q) => (
          <button key={q} onClick={() => onAsk(q)} className="card group !p-4 text-left transition hover:-translate-y-0.5">
            <span className="mb-3 block text-brand">✦</span>
            <p className="text-sm text-ink">{q}</p>
          </button>
        ))}
      </div>
    </div>
  )
}

function Thread({
  messages,
  sources,
  streaming,
  onCite,
}: {
  messages: ChatMessageType[]
  sources: SourceType[]
  streaming: boolean
  onCite: (i: number) => void
}) {
  const end = useRef<HTMLDivElement>(null)
  const last = messages[messages.length - 1]
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length, last?.content])

  return (
    <div className="scroll-thin flex-1 space-y-6 pb-4">
      {messages.map((m, i) =>
        m.isHuman ? (
          <UserBubble key={m.id} text={m.content} />
        ) : (
          <AiMessage key={m.id} m={m} sources={sources} live={streaming && i === messages.length - 1} onCite={onCite} />
        ),
      )}
      <div ref={end} />
    </div>
  )
}

const UserBubble = ({ text }: { text: string }) => (
  <div className="flex animate-rise justify-end">
    <div className="max-w-[80%] rounded-3xl rounded-br-lg bg-gradient-to-b from-brand to-brand-deep px-5 py-3 text-[15px] font-medium text-black shadow-[0_10px_30px_-12px_rgba(61,220,132,.6)]">
      {text}
    </div>
  </div>
)

function AiMessage({ m, sources, live, onCite }: { m: ChatMessageType; sources: SourceType[]; live: boolean; onCite: (i: number) => void }) {
  const text = useMemo(() => linkCitations(m.content, sources), [m.content, sources])
  const cached = m.durationMs != null && m.durationMs < 600
  return (
    <div className="flex animate-rise gap-4">
      <div className="pt-1">
        <Orb size={30} busy={live} />
      </div>
      <div className="min-w-0 flex-1">
        {!m.content && live ? (
          <p className="pt-1.5 text-sm text-ink-mute">Searching logs, incidents and templates…</p>
        ) : (
          <div className="answer">
            <Markdown
              remarkPlugins={[remarkGfm]}
              components={{
                a: ({ href, children }) =>
                  href?.startsWith('#cite-') ? (
                    <button
                      onClick={() => onCite(Number(href.slice(6)))}
                      className="mx-0.5 inline-flex h-5 min-w-[20px] -translate-y-0.5 items-center justify-center rounded-full bg-brand/15 px-1.5 align-middle text-[11px] font-semibold text-brand hover:bg-brand hover:text-black"
                      title={sources[Number(href.slice(6))]?.name}
                    >
                      {children}
                    </button>
                  ) : (
                    <a href={href} target="_blank" rel="noreferrer" className="text-brand underline-offset-2 hover:underline">
                      {children}
                    </a>
                  ),
              }}
            >
              {text}
            </Markdown>
            {live && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-brand align-middle" />}
          </div>
        )}
        {m.durationMs != null && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-ink-mute">
            <span className={`rounded-full px-2 py-0.5 ${cached ? 'bg-brand/15 text-brand' : 'bg-white/[0.05]'}`}>
              {cached ? '⚡ cached · ' : ''}
              {(m.durationMs / 1000).toFixed(m.durationMs < 1000 ? 2 : 1)} s
            </span>
            {m.sources?.length ? <span>{m.sources.length} sources cited</span> : null}
          </div>
        )}
      </div>
    </div>
  )
}

function Composer({
  busy,
  onSend,
  onStop,
  error,
  big,
}: {
  busy: boolean
  onSend: (q: string) => void
  onStop?: () => void
  error?: boolean
  big?: boolean
}) {
  const [q, setQ] = useState('')
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return onStop?.()
    onSend(q)
    setQ('')
  }
  return (
    <form onSubmit={submit} className={`${big ? '' : 'sticky bottom-4 mt-2'}`}>
      {error && <p className="mb-2 text-sm text-red-400">The copilot failed to answer (LLM rate limit or backend down). Try again in a minute.</p>}
      <div
        className={`flex items-end gap-3 rounded-[28px] border border-white/10 bg-[#0c110f]/90 p-2 pl-5 shadow-[0_20px_60px_-20px_rgba(0,0,0,.9)] backdrop-blur-xl focus-within:border-brand/40 ${
          big ? 'min-h-[72px]' : ''
        }`}
      >
        <textarea
          value={q}
          rows={1}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) submit(e)
          }}
          placeholder="Ask about an incident, a service or a time window…"
          className="max-h-40 flex-1 resize-none self-center bg-transparent py-2 text-[15px] text-ink outline-none placeholder:text-ink-mute"
        />
        <button
          type="submit"
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg ${
            busy ? 'bg-white/10 text-ink' : 'bg-gradient-to-b from-brand to-brand-deep text-black shadow-[0_0_24px_-4px_rgba(61,220,132,.8)]'
          }`}
          aria-label={busy ? 'Stop' : 'Send'}
        >
          {busy ? '■' : '↑'}
        </button>
      </div>
    </form>
  )
}

/** name like "payments ERROR 12-14 14:37" -> service + level tags */
const parseName = (name: string) => {
  const m = name.match(/^(\S+) (INFO|WARN|WARNING|ERROR|FATAL|DEBUG|CRITICAL) /)
  return m ? { service: m[1], level: m[2] } : null
}

function Evidence({ sources, focus }: { sources: SourceType[]; focus: number | null }) {
  const refs = useRef<(HTMLDivElement | null)[]>([])
  useEffect(() => {
    if (focus != null) refs.current[focus]?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [focus])
  return (
    <div className="card sticky top-5 !p-4">
      <header className="mb-3 flex items-center justify-between px-1">
        <h3 className="card-title">Evidence</h3>
        <span className="text-xs text-ink-mute">{sources.length} passages retrieved</span>
      </header>
      <div className="scroll-thin max-h-[calc(100vh-170px)] space-y-3 overflow-y-auto pr-1">
        {sources.length === 0 && <p className="px-1 text-sm text-ink-mute">Retrieved passages appear here.</p>}
        {sources.map((s, i) => (
          <EvidenceCard key={s.name} s={s} i={i} active={focus === i} ref={(el) => {
            refs.current[i] = el
          }} />
        ))}
      </div>
    </div>
  )
}

const EvidenceCard = React.forwardRef<HTMLDivElement, { s: SourceType; i: number; active: boolean }>(({ s, i, active }, ref) => {
  const [open, setOpen] = useState(false)
  const text = s.summary.join('\n')
  const tags = parseName(s.name)
  const kind = kindOf(s)
  const lines = text.split('\n')
  return (
    <div
      ref={ref}
      className={`rounded-2xl border p-3 transition ${active ? 'border-brand/60 bg-brand/[0.06]' : 'border-white/[0.06] bg-white/[0.02]'}`}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-brand/15 px-1.5 text-[11px] font-semibold text-brand">
          {i + 1}
        </span>
        {tags ? (
          <>
            <ServiceTag name={tags.service} />
            <LevelTag level={tags.level} />
          </>
        ) : (
          <span className="font-mono text-xs text-ink">{s.name}</span>
        )}
        <span className="ml-auto rounded-full bg-white/[0.05] px-2 py-0.5 text-[10px] uppercase tracking-wider text-ink-mute">{kind}</span>
      </div>
      {tags && <p className="mb-1 text-[11px] text-ink-mute">{s.name.slice(tags.service.length + tags.level.length + 2)} UTC</p>}
      <pre
        className={`scroll-thin overflow-x-auto whitespace-pre-wrap break-words rounded-xl bg-black/30 p-2.5 font-mono text-[11.5px] leading-relaxed text-ink-soft ${
          open ? '' : 'max-h-28 overflow-hidden'
        }`}
      >
        {open ? text : lines.slice(0, 6).join('\n')}
      </pre>
      <div className="mt-2 flex gap-2">
        {lines.length > 6 && (
          <button className="btn" onClick={() => setOpen(!open)}>
            {open ? 'Less' : `+${lines.length - 6} lines`}
          </button>
        )}
        {s.url && (
          <a className="btn" href={s.url} target="_blank" rel="noreferrer">
            Open in Kibana ↗
          </a>
        )}
        {tags && SERVICE_COLOR[tags.service] && <span className="ml-auto self-center text-[10px] text-ink-mute">{s.updated_at ? new Date(s.updated_at).toLocaleTimeString() : ''}</span>}
      </div>
    </div>
  )
})
