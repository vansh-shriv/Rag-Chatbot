import { useState } from "react"
import { External, Film } from "./Icons"

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 })

const num = (n) => {
  const v = Number(n)
  return n === null || n === undefined || n === "unavailable" || Number.isNaN(v) ? null : v
}

const fmtCount = (n) => {
  const v = num(n)
  return v === null ? "—" : compact.format(v)
}

const fmtDuration = (s) => {
  const v = Math.round(num(s) || 0)
  if (!v) return null
  const h = Math.floor(v / 3600)
  const m = Math.floor((v % 3600) / 60)
  const sec = String(v % 60).padStart(2, "0")
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`
}

// accepts "2025-03-04", "20250304" or an ISO timestamp
const fmtDate = (d) => {
  if (!d) return null
  const s = String(d)
  const iso = /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : s
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" })
}

const youtubeId = (url = "") => url.match(/(?:v=|youtu\.be\/|shorts\/)([\w-]{11})/)?.[1]

export default function VideoCard({ label, source, data, maxRate, leading }) {
  const meta = data?.metadata || {}
  const isYouTube = source === "youtube"
  const ytId = isYouTube ? data?.yt_video_id || youtubeId(data?.url) : null
  const [imgFailed, setImgFailed] = useState(false)

  const views = num(meta.views)
  const rate = num(meta.engagement_rate)
  const hasRate = rate !== null && views > 0
  const barWidth = hasRate && maxRate > 0 ? Math.max((rate / maxRate) * 100, 2) : 0

  const details = [
    meta.creator && (isYouTube ? meta.creator : `@${String(meta.creator).replace(/^@/, "")}`),
    fmtDate(meta.upload_date),
    fmtDuration(meta.duration),
  ].filter(Boolean)

  const platform = isYouTube ? "YouTube" : "Instagram"

  return (
    <section className={`panel glass tag-${label}`} aria-label={`Video ${label}, ${platform}`}>
      <div className="video-head">
        <span className="field-tag" aria-hidden="true">{label}</span>
        <span className="video-platform">{platform}</span>
        {data?.url && (
          <a className="icon-link" href={data.url} target="_blank" rel="noreferrer" aria-label={`Open on ${platform}`} title={`Open on ${platform}`}>
            <External />
          </a>
        )}
      </div>

      <div className="video-scroll">
        <div className="media">
          {ytId ? (
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${ytId}`}
              title={meta.title || "YouTube video"}
              loading="lazy"
              allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : meta.thumbnail && !imgFailed ? (
            <a href={data?.url} target="_blank" rel="noreferrer" aria-label={`Watch on ${platform}`}>
              <img
                src={meta.thumbnail}
                alt=""
                referrerPolicy="no-referrer"
                loading="lazy"
                onError={() => setImgFailed(true)}
              />
            </a>
          ) : (
            <div className="media-fallback">
              <Film />
              <span>Preview unavailable</span>
            </div>
          )}
        </div>

        <h2 className="video-title">{meta.title || "Untitled"}</h2>
        {details.length > 0 && <p className="video-meta">{details.join(" · ")}</p>}

        <div className="stats">
          {[
            ["Views", meta.views],
            ["Likes", meta.likes],
            ["Comments", meta.comments],
          ].map(([name, value]) => (
            <div className="stat" key={name}>
              <div className="stat-value">{fmtCount(value)}</div>
              <div className="stat-label">{name}</div>
            </div>
          ))}
        </div>

        <div className="engagement">
          <div className="engagement-row">
            Engagement
            {leading && <span className="badge">Higher</span>}
            <span className="engagement-value">{hasRate ? `${rate.toFixed(2)}%` : "—"}</span>
          </div>
          <div className="bar" role="presentation">
            <span style={{ width: `${barWidth}%` }} />
          </div>
        </div>

        {meta.hashtags?.length > 0 && (
          <div className="tags">
            {meta.hashtags.slice(0, 8).map((t) => (
              <span className="tag" key={t}>#{String(t).replace(/^#/, "")}</span>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
