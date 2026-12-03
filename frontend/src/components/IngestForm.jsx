import { useEffect, useState } from "react"

const YT_RE = /^(https?:\/\/)?((www|m)\.)?(youtube\.com\/(watch\?.*v=|shorts\/)|youtu\.be\/)[\w-]{6,}/i
const IG_RE = /^(https?:\/\/)?(www\.)?instagram\.com\/(reels?|p|tv)\/[\w-]+/i

function useElapsed(active) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    if (!active) return
    const start = Date.now()
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 500)
    return () => { clearInterval(id); setSeconds(0) }
  }, [active])
  return seconds
}

function statusText(loading, seconds) {
  if (!loading) return "Takes about 20–60 seconds."
  if (seconds < 8) return `Fetching transcripts and stats · ${seconds}s`
  if (seconds < 25) return `Embedding and indexing · ${seconds}s`
  return `Still working — the server may be waking up · ${seconds}s`
}

export default function IngestForm({ initial, loading, error, onSubmit }) {
  const [yt, setYt] = useState(initial.youtube)
  const [ig, setIg] = useState(initial.instagram)
  const [touched, setTouched] = useState(false)
  const seconds = useElapsed(loading)

  const ytError = touched && !YT_RE.test(yt.trim()) ? "Enter a YouTube video or Shorts link" : ""
  const igError = touched && !IG_RE.test(ig.trim()) ? "Enter an Instagram Reel or post link" : ""

  const handleSubmit = (e) => {
    e.preventDefault()
    setTouched(true)
    if (loading || !YT_RE.test(yt.trim()) || !IG_RE.test(ig.trim())) return
    onSubmit(yt.trim(), ig.trim())
  }

  return (
    <>
      <form className="ingest glass" onSubmit={handleSubmit} noValidate>
        <div className="field tag-A">
          <span className="field-tag" aria-hidden="true">A</span>
          <div className="field-body">
            <label htmlFor="yt">YouTube</label>
            <input
              id="yt"
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="youtube.com/watch?v=…"
              value={yt}
              onChange={(e) => setYt(e.target.value)}
              disabled={loading}
              aria-invalid={!!ytError}
              aria-describedby={ytError ? "yt-err" : undefined}
              autoFocus
            />
            {ytError && <div className="field-error" id="yt-err">{ytError}</div>}
          </div>
        </div>

        <div className="ingest-divider" />

        <div className="field tag-B">
          <span className="field-tag" aria-hidden="true">B</span>
          <div className="field-body">
            <label htmlFor="ig">Instagram Reel</label>
            <input
              id="ig"
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="instagram.com/reel/…"
              value={ig}
              onChange={(e) => setIg(e.target.value)}
              disabled={loading}
              aria-invalid={!!igError}
              aria-describedby={igError ? "ig-err" : undefined}
            />
            {igError && <div className="field-error" id="ig-err">{igError}</div>}
          </div>
        </div>

        <div className="ingest-foot">
          <span className="ingest-status" aria-live="polite">{statusText(loading, seconds)}</span>
          <button className="btn btn-primary" type="submit" disabled={loading}>
            {loading && <span className="spinner" aria-hidden="true" />}
            {loading ? "Analyzing" : "Analyze"}
          </button>
        </div>
      </form>

      {error && !loading && <div className="alert" role="alert">{error}</div>}
    </>
  )
}
