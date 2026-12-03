import { useEffect, useState } from "react"

const PLATFORMS = {
  youtube: {
    name: "YouTube",
    re: /^(https?:\/\/)?((www|m|music)\.)?(youtube\.com\/(watch\?.*v=|shorts\/)|youtu\.be\/)[\w-]{6,}/i,
  },
  instagram: {
    name: "Instagram",
    re: /^(https?:\/\/)?((www|m)\.)?instagram\.com\/(reels?|p|tv)\/[\w-]+/i,
  },
}

function detectPlatform(url) {
  const u = url.trim()
  return Object.keys(PLATFORMS).find((k) => PLATFORMS[k].re.test(u)) || null
}

const normalize = (url) => url.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/+$/, "")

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
  if (!loading) return "YouTube or Instagram, in any combination."
  if (seconds < 8) return `Fetching transcripts and stats · ${seconds}s`
  if (seconds < 25) return `Embedding and indexing · ${seconds}s`
  return `Still working — the server may be waking up · ${seconds}s`
}

function UrlField({ label, value, onChange, error, disabled, autoFocus }) {
  const platform = detectPlatform(value)
  const id = `url-${label}`
  return (
    <div className={`field tag-${label}`}>
      <span className="field-tag" aria-hidden="true">{label}</span>
      <div className="field-body">
        <label htmlFor={id}>
          Video {label}
          <span className={`field-platform ${platform ? "is-detected" : ""}`}>
            {platform ? PLATFORMS[platform].name : "YouTube or Instagram"}
          </span>
        </label>
        <input
          id={id}
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder={label === "A" ? "youtube.com/watch?v=…" : "instagram.com/reel/…"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-err` : undefined}
          autoFocus={autoFocus}
        />
        {error && <div className="field-error" id={`${id}-err`}>{error}</div>}
      </div>
    </div>
  )
}

export default function IngestForm({ initial, loading, error, onSubmit }) {
  const [a, setA] = useState(initial.a)
  const [b, setB] = useState(initial.b)
  const [touched, setTouched] = useState(false)
  const seconds = useElapsed(loading)

  const invalid = (v) => (detectPlatform(v) ? "" : "Enter a YouTube video/Shorts link or an Instagram Reel link")
  const aError = touched ? invalid(a) : ""
  const sameLink = a.trim() && normalize(a) === normalize(b)
  const bError = touched ? invalid(b) || (sameLink ? "Same link as Video A — pick a different video" : "") : ""

  const handleSubmit = (e) => {
    e.preventDefault()
    setTouched(true)
    if (loading || invalid(a) || invalid(b) || sameLink) return
    onSubmit(a.trim(), b.trim())
  }

  return (
    <>
      <form className="ingest glass" onSubmit={handleSubmit} noValidate>
        <UrlField label="A" value={a} onChange={setA} error={aError} disabled={loading} autoFocus />
        <div className="ingest-divider" />
        <UrlField label="B" value={b} onChange={setB} error={bError} disabled={loading} />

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
