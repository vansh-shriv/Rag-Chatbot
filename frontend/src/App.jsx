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

export default function App() {
  const [result, setResult]   = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState("")
  const [urls, setUrls]       = useState({ youtube: "", instagram: "" })
  const [threadId, setThreadId] = useState(null)

  const handleIngest = async (youtube, instagram) => {
    setUrls({ youtube, instagram })
    setLoading(true)
    setError("")
    try {
      const res = await fetch(`${API}/ingest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ youtube_url: youtube, instagram_url: instagram }),
      })
      if (!res.ok) throw new Error(await readError(res))
      setResult(await res.json())
      // fresh conversation memory for every new pair of videos
      setThreadId(`thread-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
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
          <VideoCard label="A" source="youtube" data={result.video_a} maxRate={maxRate} leading={leader === "A"} />
          <VideoCard label="B" source="instagram" data={result.video_b} maxRate={maxRate} leading={leader === "B"} />
          <ChatPanel key={threadId} threadId={threadId} />
        </main>
      ) : (
        <main className="landing">
          <div className="landing-inner">
            <h1>Compare two videos.</h1>
            <p className="lede">
              Paste a YouTube video and an Instagram Reel. Both get transcribed and indexed
              so you can ask why one performs better than the other.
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
