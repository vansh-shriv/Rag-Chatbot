import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import { ArrowDown, ArrowUp, Chevron, Stop } from "./Icons"

const API = import.meta.env.VITE_API_URL

const SUGGESTED = [
  "Which video has the better engagement rate, and by how much?",
  "Why might one video have outperformed the other?",
  "Compare how each video hooks viewers in the opening.",
  "What should Video B change to perform better?",
]

const STICK_THRESHOLD = 48 // px from bottom that still counts as "at the bottom"

let idCounter = 0
const uid = () => `m${++idCounter}`

const sourceKey = (s) => `${s.video_id}-${s.chunk_index}`

const dedupeSources = (list = []) => {
  const seen = new Set()
  return list.filter((s) => {
    const k = sourceKey(s)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

// "[Video A, Chunk 3]" or "[Video A, Chunk 3; Video B, Chunk 1]" → clickable citation links
const CITE_GROUP = /\[([^\]]*?Video\s+[AB][^\]]*?)\](?!\()/gi
const CITE_ONE = /Video\s+([AB])\s*,?\s*Chunk\s+(\d+)/gi

function linkCitations(text) {
  return text.replace(CITE_GROUP, (whole, inner) => {
    const links = [...inner.matchAll(CITE_ONE)].map(([, v, c]) => {
      const video = v.toUpperCase()
      return `[${video}${c}](#cite-${video}-${c})`
    })
    return links.length ? links.join(" ") : whole
  })
}

function AssistantMessage({ msg, isLive }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(null)
  const itemRefs = useRef({})

  const sources = msg.sources || []
  const content = useMemo(() => linkCitations(msg.content), [msg.content])

  const focusSource = useCallback((key) => {
    setOpen(true)
    setActive(key)
  }, [])

  // bring the clicked citation's source into view (inside the chat scroller only)
  useEffect(() => {
    if (!active || !open) return
    itemRefs.current[active]?.scrollIntoView({ block: "nearest", behavior: "smooth" })
    const t = setTimeout(() => setActive(null), 1800)
    return () => clearTimeout(t)
  }, [active, open])

  const components = useMemo(() => ({
    a({ href = "", children }) {
      if (href.startsWith("#cite-")) {
        const key = href.slice(6)
        return (
          <button
            type="button"
            className={`cite cite-${key[0]}`}
            onClick={() => focusSource(key)}
            title={`Show source: Video ${key[0]}, chunk ${key.slice(2)}`}
          >
            {children}
          </button>
        )
      }
      return <a href={href} target="_blank" rel="noreferrer">{children}</a>
    },
    table({ children }) {
      return <div className="table-wrap"><table>{children}</table></div>
    },
  }), [focusSource])

  const waiting = isLive && !msg.content

  return (
    <div className="msg-assistant">
      {waiting ? (
        <div className="typing" aria-label="Thinking"><span /><span /><span /></div>
      ) : (
        <div className="md">
          <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
            {content}
          </ReactMarkdown>
          {isLive && <span className="caret" aria-hidden="true" />}
        </div>
      )}

      {msg.status === "stopped" && <div className="msg-status">Stopped</div>}
      {msg.status === "error" && <div className="msg-status error" role="alert">{msg.error}</div>}

      {sources.length > 0 && (
        <>
          <button
            type="button"
            className="sources-toggle"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            <Chevron /> {sources.length} sources
          </button>
          {open && (
            <ul className="sources">
              {sources.map((s) => {
                const key = sourceKey(s)
                return (
                  <li
                    key={key}
                    ref={(el) => { itemRefs.current[key] = el }}
                    className={`source tag-${s.video_id} ${active === key ? "active" : ""}`}
                  >
                    <span className="source-dot" aria-hidden="true" />
                    <div>
                      <div className="source-head">
                        Video {s.video_id} · Chunk {s.chunk_index}
                        <span>{Number(s.score).toFixed(2)}</span>
                      </div>
                      <p>{s.text_preview}</p>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

export default function ChatPanel({ threadId }) {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState("")
  const [streaming, setStreaming] = useState(false)
  const [showJump, setShowJump] = useState(false)

  const scrollerRef = useRef(null)
  const inputRef = useRef(null)
  const abortRef = useRef(null)
  const stickRef = useRef(true)    // follow new content only while the user is at the bottom
  const jumpingRef = useRef(false) // ignore scroll events during a programmatic smooth scroll

  const distanceFromBottom = () => {
    const el = scrollerRef.current
    return el ? el.scrollHeight - el.scrollTop - el.clientHeight : 0
  }

  const handleScroll = () => {
    const atBottom = distanceFromBottom() < STICK_THRESHOLD
    if (jumpingRef.current) {
      if (atBottom) jumpingRef.current = false
      return
    }
    stickRef.current = atBottom
    setShowJump(!atBottom)
  }

  // pin to the bottom as tokens stream in — but never yank the user back if they scrolled up
  useLayoutEffect(() => {
    const el = scrollerRef.current
    if (el && stickRef.current) el.scrollTop = el.scrollHeight
  }, [messages])

  const jumpToLatest = () => {
    const el = scrollerRef.current
    if (!el) return
    stickRef.current = true
    jumpingRef.current = true
    setShowJump(false)
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" })
    setTimeout(() => { jumpingRef.current = false }, 900)
  }

  // auto-grow the composer
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }, [input])

  useEffect(() => () => abortRef.current?.abort(), [])

  const send = async (text) => {
    const query = (text ?? input).trim()
    if (!query || streaming) return

    const assistantId = uid()
    setInput("")
    stickRef.current = true
    setShowJump(false)
    setMessages((m) => [
      ...m,
      { id: uid(), role: "user", content: query },
      { id: assistantId, role: "assistant", content: "", sources: [], status: "streaming" },
    ])
    setStreaming(true)

    const patch = (fn) =>
      setMessages((m) => m.map((x) => (x.id === assistantId ? { ...x, ...fn(x) } : x)))

    const controller = new AbortController()
    abortRef.current = controller

    try {
      const res = await fetch(`${API}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, thread_id: threadId }),
        signal: controller.signal,
      })
      if (!res.ok || !res.body) throw new Error(`Server responded with ${res.status}`)

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ""
      let finished = false

      while (!finished) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split(/\r?\n/)
        buffer = lines.pop()

        for (const line of lines) {
          if (!line.startsWith("data:")) continue
          let data
          try { data = JSON.parse(line.slice(5).trim()) } catch { continue }

          if (data.token !== undefined) patch((x) => ({ content: x.content + data.token }))
          else if (data.sources) patch(() => ({ sources: dedupeSources(data.sources) }))
          else if (data.error) throw new Error(data.error)
          else if (data.done) { finished = true; break }
        }
      }
      patch(() => ({ status: "done" }))
    } catch (e) {
      if (e.name === "AbortError") patch(() => ({ status: "stopped" }))
      else
        patch(() => ({
          status: "error",
          error: e instanceof TypeError
            ? "Couldn't reach the server. Check your connection and try again."
            : `Something went wrong: ${e.message}`,
        }))
    } finally {
      abortRef.current = null
      setStreaming(false)
      inputRef.current?.focus()
    }
  }

  const stop = () => abortRef.current?.abort()

  const handleKey = (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send()
    }
  }

  const lastId = messages[messages.length - 1]?.id

  return (
    <section className="panel glass chat" aria-label="Chat about the videos">
      <div className="chat-head">
        Ask about these videos
        <small>Answers cite transcript chunks</small>
      </div>

      <div className="chat-body">
        <div
          className="chat-scroll"
          ref={scrollerRef}
          onScroll={handleScroll}
          role="log"
          aria-live="polite"
          aria-busy={streaming}
        >
          {messages.length === 0 ? (
            <div className="chat-empty">
              <h2>What do you want to know?</h2>
              <p>Ask about performance, hooks, or what to improve.</p>
              <div className="suggestions">
                {SUGGESTED.map((q) => (
                  <button key={q} type="button" className="suggestion" onClick={() => send(q)}>
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) =>
              m.role === "user" ? (
                <div key={m.id} className="msg-user">{m.content}</div>
              ) : (
                <AssistantMessage key={m.id} msg={m} isLive={streaming && m.id === lastId} />
              )
            )
          )}
        </div>

        {showJump && (
          <button type="button" className="jump glass glass-pill" onClick={jumpToLatest}>
            <ArrowDown width={14} height={14} />
            {streaming ? "New reply" : "Jump to latest"}
          </button>
        )}
      </div>

      <form
        className="composer"
        onSubmit={(e) => { e.preventDefault(); send() }}
      >
        <label htmlFor="chat-input" className="visually-hidden">Message</label>
        <textarea
          id="chat-input"
          ref={inputRef}
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKey}
          placeholder="Ask a question…"
        />
        {streaming ? (
          <button type="button" className="send" onClick={stop} aria-label="Stop generating" title="Stop">
            <Stop />
          </button>
        ) : (
          <button type="submit" className="send" disabled={!input.trim()} aria-label="Send" title="Send (Enter)">
            <ArrowUp />
          </button>
        )}
      </form>
    </section>
  )
}
