import React, { useEffect, useState } from 'react'

import {
  actions,
  AppStatus,
  thunkActions,
  useAppDispatch,
  useAppSelector,
} from 'store/provider'
import { Header } from 'components/header'
import { Chat } from 'components/chat/chat'
import SearchInput from 'components/search_input'
import { ReactComponent as ChatIcon } from 'images/chat_icon.svg'
import { ReactComponent as ElasticLogo } from 'images/elastic_logo.svg'
import { SearchResults } from './components/search_results'

const App = () => {
  const dispatch = useAppDispatch()
  const status = useAppSelector((state) => state.status)
  const sources = useAppSelector((state) => state.sources)
  const [summary, ...messages] = useAppSelector((state) => state.conversation)
  const hasSummary = useAppSelector(
    (state) => !!state.conversation?.[0]?.content
  )
  const [searchQuery, setSearchQuery] = useState<string>('')

  const handleSearch = (query: string) => {
    dispatch(thunkActions.search(query))
  }
  const handleSendChatMessage = (query: string) => {
    dispatch(thunkActions.askQuestion(query))
  }
  const handleAbortRequest = () => {
    dispatch(thunkActions.abortRequest())
  }
  const handleToggleSource = (name) => {
    dispatch(actions.sourceToggle({ name }))
  }
  const handleSourceClick = (name) => {
    dispatch(actions.sourceToggle({ name, expanded: true }))

    setTimeout(() => {
      document
        .querySelector(`[data-source="${name}"]`)
        ?.scrollIntoView({ behavior: 'smooth' })
    }, 300)
  }

  const suggestedQueries = [
    'Is anything broken right now?',
    'Why are checkouts failing in the last 15 minutes?',
    'Which service had the most errors in the last hour?',
    'Which SSH users and IPs had failed logins?',
  ]

  // LogPilot: one "summarize" button per recent incident (open ones first)
  const [incidents, setIncidents] = useState<
    { incident_id: string; status: string; origin: string }[]
  >([])
  useEffect(() => {
    fetch('/api/incidents')
      .then((res) => res.json())
      .then(setIncidents)
      .catch(() => setIncidents([]))
  }, [status])
  const summaryQuery = (id: string) =>
    `Write a short postmortem for incident ${id}: what happened, when, impact, probable origin, and supporting evidence.`

  return (
    <>
      <Header />

      <div className="p-4 max-w-2xl mx-auto">
        <SearchInput
          onSearch={handleSearch}
          value={searchQuery}
          appStatus={status}
        />

        {status === AppStatus.Idle ? (
          <div className="mx-auto my-6">
            {incidents.length > 0 && (
              <div className="mb-6">
                <h2 className="text-zinc-400 text-sm font-medium mb-3">
                  Incidents
                </h2>
                <div className="flex flex-wrap gap-2">
                  {incidents.map((inc) => (
                    <button
                      key={inc.incident_id}
                      className={`px-3 py-2 rounded-md shadow text-sm ${
                        inc.status === 'open'
                          ? 'bg-red-100 text-red-800 hover:bg-red-200'
                          : 'bg-zinc-200 text-zinc-700 hover:bg-zinc-300'
                      }`}
                      onClick={(e) => {
                        e.preventDefault()
                        const query = summaryQuery(inc.incident_id)
                        setSearchQuery(query)
                        handleSearch(query)
                      }}
                    >
                      Summarize {inc.incident_id} ({inc.origin}, {inc.status})
                    </button>
                  ))}
                </div>
              </div>
            )}
            <h2 className="text-zinc-400 text-sm font-medium mb-3  inline-flex items-center gap-2">
              <ChatIcon /> Common questions
            </h2>
            <div className="flex flex-col space-y-4">
              {suggestedQueries.map((query) => (
                <button
                  key={query}
                  className="hover:-translate-y-1 hover:shadow-lg hover:bg-zinc-300 transition-transform h-12 px-4 py-2 bg-zinc-200 rounded-md shadow flex items-center text-zinc-700"
                  onClick={(e) => {
                    e.preventDefault()
                    setSearchQuery(query)
                    handleSearch(query)
                  }}
                >
                  {query}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {hasSummary ? (
              <div className="max-w-2xl mx-auto relative">
                <Chat
                  status={status}
                  messages={messages}
                  summary={summary}
                  onSend={handleSendChatMessage}
                  onAbortRequest={handleAbortRequest}
                  onSourceClick={handleSourceClick}
                />

                <SearchResults
                  results={sources}
                  toggleSource={handleToggleSource}
                />
              </div>
            ) : (
              <div className="h-36 p-6 bg-white rounded-md shadow flex flex-col justify-start items-center gap-4 mt-6">
                <ElasticLogo className="w-16 h-16" />
                <p className="text-center text-zinc-400 text-sm ">
                  Looking that up for you...
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </>
  )
}

export default App
