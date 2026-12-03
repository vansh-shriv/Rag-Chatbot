import os
import json
import uuid
from fastapi import FastAPI , HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sse_starlette.sse import EventSourceResponse
from pydantic import BaseModel, Field
from dotenv import load_dotenv
from ingest import ingest_videos, detect_platform
from rag_agent import chat_stream,graph

load_dotenv()

app = FastAPI(title="Video RAG Chatbot API")

allowed_origins = [
    "http://localhost:3000",
    "http://localhost:5173",
    os.getenv("FRONTEND_URL", ""),
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o for o in allowed_origins if o],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class IngestRequest(BaseModel):
    # Any mix of YouTube / Instagram links
    video_a_url: str | None = None
    video_b_url: str | None = None
    # Isolates this comparison from other users; reuse it as thread_id when chatting
    session_id: str = Field(default="default", min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    # Legacy field names (YouTube vs Instagram) - still accepted
    youtube_url: str | None = None
    instagram_url: str | None = None

    def urls(self) -> tuple[str, str]:
        a = (self.video_a_url or self.youtube_url or "").strip()
        b = (self.video_b_url or self.instagram_url or "").strip()
        return a, b

class ChatRequest(BaseModel):
    query:str
    thread_id:str="default"

video_metadata_store = {}


@app.get("/")
def root():
    return {"status":"Video RAG Api is running"}

@app.post("/ingest")
async def ingest(request:IngestRequest):
    url_a, url_b = request.urls()

    # validate before doing any expensive work
    if not url_a or not url_b:
        raise HTTPException(status_code=400, detail="Provide two video links (Video A and Video B)")
    if url_a.rstrip("/") == url_b.rstrip("/"):
        raise HTTPException(status_code=400, detail="Video A and Video B are the same link - pick two different videos")
    try:
        platform_a, platform_b = detect_platform(url_a), detect_platform(url_b)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    try:
        print(f"\n[API] Ingesting Videos")
        print(f"[API] Video A ({platform_a}): {url_a}")
        print(f"[API] Video B ({platform_b}): {url_b}")

        result = ingest_videos(url_a, url_b, session_id=request.session_id)

        video_metadata_store[request.session_id] = {
            "A": result["video_a"]["metadata"],
            "B": result["video_b"]["metadata"],
        }

        return {
            "success" :True,
            "video_a":result["video_a"],
            "video_b":result["video_b"],
        }

    except Exception as e:
        print(f"[API] Ingest Error: {str(e)}")
        raise HTTPException(status_code=500,detail=str(e))

@app.post("/chat")
async def chat(request: ChatRequest):
    async def event_generator():
        sources = []
        full_response = ""

        try:
            async for token in chat_stream(request.query,request.thread_id):
                full_response += token
                yield{
                    "event":"token",
                    "data":json.dumps({"token":token})
                }
            config = {"configurable":{"thread_id":request.thread_id}}
            state = graph.get_state(config)
            if state and state.values:
                sources = state.values.get("sources",[])

            yield {
                "event":"sources",
                "data":json.dumps({"sources":sources})
            }

            yield {
                "event":"done",
                "data":json.dumps({"done":True})
            }
        
        except Exception as e:
            print(f"[API] Chat Stream Error: {str(e)}")
            yield{
                "event":"error",
                "data":json.dumps({"error":str(e)})
            }
    
    return EventSourceResponse(event_generator())

@app.get("/metadata")
def get_metadata(session_id: str = "default"):
    stored = video_metadata_store.get(session_id)
    if not stored:
        raise HTTPException(status_code = 404,detail = "No videos ingested for this session")
    return {
        "video_a":stored.get("A",{}),
        "video_b":stored.get("B",{}),
    }

@app.get("/health")
def health():
    return {"status":"ok"}
