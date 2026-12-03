import { useState } from "react"
import VideoCard from "./components/VideoCard"
import ChatPanel from "./components/ChatPanel"
import IngestForm from "./components/IngestForm"
import { Mark, Plus } from "./components/Icons"

const API = import.meta.env.VITE_API_URL

async function readError(res) {
  try {
    const body = await res.json()
    return body.detail || body.error || `Request failed (${res.status})`
  } catch {
    return `Request failed (${res.status})`
  }
}

const newSessionId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`

export default function App() {
  const [result, setResult]   = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState("")
  const [urls, setUrls]       = useState({ a: "", b: "" })
  const [threadId, setThreadId] = useState(null)

  const handleIngest = async (a, b) => {
    setUrls({ a, b })
    setLoading(true)
    setError("")
    // one id per comparison: isolates these videos from other users in the vector DB
    // and doubles as the chat thread id, so chat memory is fresh for every new pair
    const sessionId = newSessionId()
    try {
      const res = await fetch(`${API}/ingest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ video_a_url: a, video_b_url: b, session_id: sessionId }),
      })
      if (!res.ok) throw new Error(await readError(res))
      setResult(await res.json())
      setThreadId(sessionId)
    } catch (e) {
      setError(
        e instanceof TypeError
          ? "Couldn't reach the server. It may be waking up — try again in a moment."
          : e.message
      )
    } finally {
      setLoading(false)
    }
  }

  const reset = () => {
    setResult(null)
    setError("")
  }

  const rateA = Number(result?.video_a?.metadata?.engagement_rate) || 0
  const rateB = Number(result?.video_b?.metadata?.engagement_rate) || 0
  const maxRate = Math.max(rateA, rateB)
  const leader = rateA && rateB && rateA !== rateB ? (rateA > rateB ? "A" : "B") : null

  return (
    <div className={`app ${result ? "is-ready" : ""}`}>
      <header className="topbar">
        <div className="brand">
          <Mark />
          VideoRAG
        </div>
        {result && (
          <button className="btn btn-glass" onClick={reset}>
            <Plus /> New comparison
          </button>
        )}
      </header>

      {result ? (
        <main className="workspace">
          <VideoCard label="A" source={result.video_a.source} data={result.video_a} maxRate={maxRate} leading={leader === "A"} />
          <VideoCard label="B" source={result.video_b.source} data={result.video_b} maxRate={maxRate} leading={leader === "B"} />
          <ChatPanel key={threadId} threadId={threadId} />
        </main>
      ) : (
        <main className="landing">
          <div className="landing-inner">
            <h1>Compare two videos.</h1>
            <p className="lede">
              Paste any two YouTube videos or Instagram Reels — same platform or one of each.
              Both get transcribed and indexed so you can ask why one performs better.
            </p>
            <IngestForm
              initial={urls}
              loading={loading}
              error={error}
              onSubmit={handleIngest}
            />
          </div>
        </main>
      )}
    </div>
  )
}
