# VideoRAG — AI Video Analytics Chatbot

A full-stack RAG chatbot that ingests any two social media videos — YouTube vs YouTube, Instagram vs Instagram,
or one of each —
computes engagement analytics, and lets creators have a contextual conversation about their content —
with streaming responses and clickable, chunk-level citations.

Built as a technical screening submission. Every output is dynamic — no hardcoded responses.

**Live demo:** https://rag-chatbot-kappa-ashen.vercel.app
(backend on Render's free tier — the first request after idle can take up to a minute while it wakes up)

---

## What it does

- Takes two video links in any combination of YouTube (videos/Shorts) and Instagram Reels — the platform is
  detected from each URL, so there's no mode to pick
- Pulls transcripts and real metadata (views, likes, comments, duration, engagement rate) for both
- Chunks transcripts, embeds them with Cohere, and stores them in Qdrant tagged by `video_label` (A / B) and platform
- Runs a LangGraph RAG agent (Groq, `openai/gpt-oss-120b`) that retrieves from each video separately before generating
- Streams responses token by token over Server-Sent Events
- Cites exact source chunks (`[Video A, Chunk 3]`), rendered as clickable chips that open the matching transcript excerpt
- Keeps multi-turn memory per comparison via LangGraph `MemorySaver` (a fresh thread for every new pair of videos)

### Interface

- Two generic "Video A / Video B" fields that show the detected platform as you paste, with validation for
  unsupported or duplicate links
- Minimal "liquid glass" UI — translucent blurred panels, system fonts, automatic light/dark mode
- Responsive: three columns on desktop, two on tablet, stacked on mobile
- Chat auto-follows the stream only while you're at the bottom; scroll up to read and it stays put, with a
  "Jump to latest" button to return
- Markdown answers (tables, lists), stop-generation button, one-click suggested questions
- Side-by-side engagement bars scaled against each other, with the leader highlighted

---

## Stack and why

| Component | Choice | Why |
|---|---|---|
| LLM | Groq — `openai/gpt-oss-120b` (configurable via `GROQ_MODEL`) | Very fast inference, generous free tier, swappable without code changes |
| Embeddings | Cohere `embed-english-light-v3.0` (384-dim) | Hosted API — no model weights in the backend image, so it fits a small free-tier server |
| Vector DB | Qdrant (Cloud in production, Docker locally) | Native payload filtering by `video_label`, free tier, same client for both |
| Orchestration | LangGraph | Stateful retrieve → generate graph with built-in checkpointed memory |
| YouTube transcript | Supadata transcript API | YouTube blocks transcript scraping from cloud IPs (Render, AWS, …); a hosted API avoids that without proxies |
| YouTube stats | YouTube Data API v3 | Official, free quota (10K units/day), real like/comment counts and duration |
| Instagram stats | Apify `instagram-scraper` | Most reliable public scraper for Reel stats |
| Frontend | React 19 + Vite, `react-markdown` + `remark-gfm` | Small bundle, streaming-friendly |
| Hosting | Render (API) + Vercel (frontend) + Qdrant Cloud | All have free tiers |

---

## Architecture

```
 Browser (Vercel)                    FastAPI (Render)                      External services
 ─────────────────                   ────────────────                      ─────────────────
 IngestForm ── POST /ingest ──────▶  ingest.py  (detect platform per URL → matching extractor)
                                       ├─ extractors/youtube.py ────────▶ Supadata (transcript)
                                       │                          ────────▶ YouTube Data API (stats)
                                       ├─ extractors/instagram.py ──────▶ yt-dlp (caption) + Apify (stats)
                                       ├─ chunk (500 chars, 50 overlap)
                                       ├─ embedder.py ──────────────────▶ Cohere embed
                                       └─ upsert ───────────────────────▶ Qdrant (video_chunks)

 ChatPanel ─── POST /chat (SSE) ──▶  rag_agent.py (LangGraph)
            ◀── token / sources /      retrieve: embed query → Qdrant top-5 per video
                done / error events    generate: Groq LLM with retrieved context + history
```

---

## Project structure

```
RAG-Chatbot/
├── backend/
│   ├── main.py              # FastAPI app — /ingest, /chat (SSE), /metadata, /health; CORS
│   ├── ingest.py            # Platform detection → extraction → chunking → embedding → Qdrant
│   ├── rag_agent.py         # LangGraph graph: retrieve → generate, with MemorySaver
│   ├── embedder.py          # Cohere embeddings (documents + queries)
│   ├── extractors/
│   │   ├── youtube.py       # Supadata transcript + YouTube Data API v3 stats
│   │   └── instagram.py     # yt-dlp (caption) + Apify (stats)
│   ├── test_*.py            # Manual scripts for each stage
│   └── requirements.txt
├── frontend/
│   ├── index.html
│   ├── src/
│   │   ├── App.jsx              # Landing ↔ workspace, ingest request, per-comparison thread
│   │   ├── index.css            # Design tokens + liquid glass styles
│   │   └── components/
│   │       ├── IngestForm.jsx   # Video A/B inputs, platform detection, validation, progress
│   │       ├── VideoCard.jsx    # Embed/thumbnail, stats, engagement comparison
│   │       ├── ChatPanel.jsx    # Streaming chat, scroll handling, citations, sources
│   │       └── Icons.jsx
│   └── package.json
├── docker-compose.yml       # Local Qdrant
├── .env.example
└── README.md
```

---

## Environment variables

| Variable | Where | Required | Purpose |
|---|---|---|---|
| `GROQ_API_KEY` | backend | yes | LLM |
| `GROQ_MODEL` | backend | no | Defaults to `openai/gpt-oss-120b` |
| `COHERE_API_KEY` | backend | yes | Embeddings |
| `SUPADATA_API_KEY` | backend | yes | YouTube transcripts |
| `SUPADATA_MODE` | backend | no | `auto` (default — captions, else AI-generated) or `native` (captions only, fewer credits) |
| `YOUTUBE_API_KEY` | backend | recommended | Real YouTube stats and duration; without it yt-dlp is used, which is blocked on cloud hosts |
| `APIFY_TOKEN` | backend | recommended | Instagram views/likes/comments; without it stats are 0 |
| `QDRANT_URL`, `QDRANT_API_KEY` | backend | prod | Qdrant Cloud; if unset, connects to `localhost:6333` |
| `FRONTEND_URL` | backend | prod | Allowed CORS origin — exact URL, no trailing slash |
| `VITE_API_URL` | frontend | yes | Backend base URL, baked in at build time |

---

## Local setup

### Prerequisites
- Python 3.10+
- Node.js 20+
- Docker Desktop (for local Qdrant)

### 1. Backend

```bash
git clone https://github.com/vansh-shriv/Rag-chatbot.git
cd Rag-chatbot
cp .env.example .env          # fill in your keys

cd backend
python -m venv venv
venv\Scripts\activate         # Windows  (macOS/Linux: source venv/bin/activate)
pip install -r requirements.txt
```

### 2. Qdrant

```bash
docker compose up -d          # from the repo root
```

Leave `QDRANT_URL` / `QDRANT_API_KEY` unset to use this local instance.

### 3. Start the backend

```bash
cd backend
uvicorn main:app --reload --port 8000
```

### 4. Start the frontend

Vite reads env files from `frontend/`, not the repo root, so create `frontend/.env.local`:

```
VITE_API_URL=http://localhost:8000
```

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173**

---

## Deployment

**Backend — Render (Web Service)**
- Root directory: `backend`
- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn main:app --host 0.0.0.0 --port $PORT`
- Environment: all backend variables above, including `FRONTEND_URL=https://<your-app>.vercel.app`

**Frontend — Vercel**
- Root directory: `frontend` (framework preset: Vite)
- Environment: `VITE_API_URL=https://<your-service>.onrender.com` — redeploy after changing it, since it's baked into the build

**Vector DB — Qdrant Cloud**
- Create a free cluster and set `QDRANT_URL` / `QDRANT_API_KEY` on Render. The `video_chunks` collection and its
  `video_label` index are created automatically on first ingest.
- Free clusters are suspended after a period of inactivity — resume them from the Qdrant console if `/chat`
  starts failing with connection resets.

---

## API endpoints

| Method | Endpoint | Description |
|---|---|---|
| POST | `/ingest` | `{ video_a_url, video_b_url }` (any YouTube/Instagram mix) → runs the full pipeline, returns platform + metadata for both. Legacy `{ youtube_url, instagram_url }` is still accepted. Returns 400 for unsupported or identical links |
| POST | `/chat` | `{ query, thread_id }` → SSE stream of `token`, `sources`, `done` (or `error`) events |
| GET | `/metadata` | Metadata of the last ingested pair |
| GET | `/health` | Health check |

---

## Cost at scale — 1,000 creators/day

**Ingestion (per video pair)** — costs below are per video, so a same-platform pair doubles that platform's cost
- YouTube transcript: one Supadata request per video (`native` mode is cheapest; `auto` costs more only when
  a video has no captions and the transcript must be generated)
- Embeddings: one Cohere call per ~96 chunks — a typical video is a handful of chunks
- YouTube Data API: ~1 unit per video against a 10K/day free quota
- Apify Instagram: ~$0.004/run → ~$4/day for 1,000 Reels
- Qdrant: fits comfortably in the free cluster at this volume (a few hundred small 384-dim vectors per creator)

**Query (per chat message)**
- One Cohere query embedding + one Groq completion

Transcripts and Instagram stats are the dominant per-pair costs; LLM and embedding costs per message are small.
Check each provider's current pricing page for exact numbers.

**What breaks at 10,000 users**
- Ingestion is synchronous inside the request — move it to a queue (Celery/RQ + Redis) and poll for status
- `MemorySaver` and `/metadata` live in process memory — move to a persistent checkpointer (Postgres/Redis)
- All users share one `video_chunks` collection keyed only by `A`/`B` — namespace by session or user
- Apify and Supadata rate limits become the bottleneck — negotiate volume tiers or cache by video ID

---

## Known limitations and trade-offs

- **Shared index:** chunks are labelled only `A` / `B`, so two people ingesting at the same time overwrite each
  other. Fine for a demo; needs per-session namespacing for real multi-user use.
- **In-memory state:** chat memory and `/metadata` reset whenever the Render instance restarts or sleeps.
- **Instagram vs Instagram is the thinnest comparison:** both sides are caption-only, so there's far less
  material to retrieve than with YouTube transcripts.
- **Instagram transcript:** Reels rarely have subtitles, so the caption is used as the content signal. For full
  coverage, send the audio to Supadata (it accepts Instagram URLs) or Whisper.
- **Instagram thumbnail:** Instagram's CDN links expire and sometimes refuse hotlinking; the card falls back to
  a "Preview unavailable" state with a link to the original.
- **Non-English videos:** Supadata falls back to the first available language, but the embedding model is
  English-only. Switch to `embed-multilingual-light-v3.0` (also 384-dim) and re-ingest for better non-English retrieval.
- **Cold starts:** Render's free tier sleeps when idle; the UI shows a "server may be waking up" message during
  long requests.
