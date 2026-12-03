import os
from urllib.parse import urlparse
from dotenv import load_dotenv
from langchain_text_splitters import RecursiveCharacterTextSplitter
from qdrant_client import QdrantClient
from qdrant_client.models import ( Distance, VectorParams, PointStruct, Filter, FieldCondition, MatchValue )
from extractors.youtube import extract_youtube
from extractors.instagram import extract_instagram
from embedder import embed_documents, VECTOR_DIM

load_dotenv()

COLLECTION_NAME = "video_chunks"
CHUNK_SIZE = 500
CHUNK_OVERLAP = 50
qdrant_url = os.getenv("QDRANT_URL")
qdrant_api_key = os.getenv("QDRANT_API_KEY")


if qdrant_url and qdrant_api_key:
    qdrant = QdrantClient(url=qdrant_url,api_key=qdrant_api_key)
else:
    qdrant = QdrantClient(host="localhost",port=6333)

# it will create qdrant collection if it doesnt exist
def ensure_collection():
    existing = [c.name for c in qdrant.get_collections().collections]
    if COLLECTION_NAME not in existing:
        qdrant.create_collection(
            collection_name = COLLECTION_NAME,
            vectors_config=VectorParams(
                size = VECTOR_DIM,
                distance = Distance.COSINE
            )
        )
        print(f"[Ingest] Created Qdrant collection '{COLLECTION_NAME}'")
    else:
        print(f"[Ingest] Using existing Qdrant collection '{COLLECTION_NAME}'")
    
    # Ensure payload index on "video_label" exists
    info = qdrant.get_collection(COLLECTION_NAME)
    if "video_label" not in info.payload_schema:
        qdrant.create_payload_index(
            collection_name=COLLECTION_NAME,
            field_name="video_label",
            field_schema="keyword"
        )
        print(f"[Ingest] Created payload index for 'video_label'")

# it will delete existing chunks for a video label before re-ingesting
def clear_video_chunks(video_label: str):
    qdrant.delete(
        collection_name = COLLECTION_NAME,
        points_selector = Filter(
            must = [
                FieldCondition(
                    key="video_label",
                    match=MatchValue(value=video_label)
                )
            ]
        )
    )
    print(f"[Ingest] Cleared old chunks for Video {video_label}")

# it will split transcript into overlapping chunks
def chunk_transcript(transcript_text:str,video_label:str,metadata:dict)->list[dict]:
    splitter = RecursiveCharacterTextSplitter(
        chunk_size = CHUNK_SIZE,
        chunk_overlap = CHUNK_OVERLAP,
        separators=["\n\n","\n","."," ",""]
    )
    chunks = splitter.split_text(transcript_text)
    print(f"[Ingest] Video {video_label}: {len(chunks)} chunks from transcript")

    result = []

    for i,chunk in enumerate(chunks):
        result.append({
            "chunk_index":i,
            "text":chunk,
            "video_label":video_label,
            "metadata":metadata,
        })
    return result

# it will embed each chunk and upsert into Qdrant with full metadata payload
def embed_and_store(chunks:list[dict]):
    if not chunks:
        print("[Ingest] No chunks to embed")
        return
    
    texts = [c["text"] for c in chunks]

    print(f"[Ingest] Embedding {len(texts)} chunks via Cohere...")
    vectors = embed_documents(texts)

    points = []
    for i, (chunk,vector) in enumerate(zip(chunks,vectors)):
        payload = {
             "text": chunk["text"],
            "chunk_index": chunk["chunk_index"],
            "video_label": chunk["video_label"],
            "title": chunk["metadata"].get("title", ""),
            "creator": chunk["metadata"].get("creator", ""),
            "views": chunk["metadata"].get("views", 0),
            "likes": chunk["metadata"].get("likes", 0),
            "comments": chunk["metadata"].get("comments", 0),
            "engagement_rate": chunk["metadata"].get("engagement_rate", 0),
            "duration": chunk["metadata"].get("duration", 0),
            "upload_date": chunk["metadata"].get("upload_date", ""),
            "hashtags": chunk["metadata"].get("hashtags", []),
            "source": chunk["metadata"].get("source", ""),
            "url": chunk["metadata"].get("url", "")
        }
        points.append(
            PointStruct(
                id = abs(hash(f"{chunk['video_label']}_{chunk['chunk_index']}")),
                vector=vector,
                payload=payload
            )
        )

    qdrant.upsert(collection_name=COLLECTION_NAME,points=points)
    print(f"[Ingest] Stored {len(points)} points in Qdrant")

# Works out which platform a URL belongs to
def detect_platform(url: str) -> str:
    url = url.strip()
    if "://" not in url:
        url = "https://" + url
    host = (urlparse(url).hostname or "").lower()
    if host.startswith("www."):
        host = host[4:]
    if host in ("youtube.com", "m.youtube.com", "youtu.be", "music.youtube.com"):
        return "youtube"
    if host in ("instagram.com", "m.instagram.com"):
        return "instagram"
    raise ValueError(f"Unsupported link: {url} - use a YouTube or Instagram URL")

EXTRACTORS = {
    "youtube": extract_youtube,
    "instagram": extract_instagram,
}

# Master ingestion function - any mix of YouTube / Instagram for A and B
def ingest_videos(url_a: str, url_b: str) -> dict:
    ensure_collection()

    videos = {}
    for label, url in (("A", url_a), ("B", url_b)):
        platform = detect_platform(url)
        print(f"\n[Ingest] Extracting Video {label} ({platform})")
        videos[label] = EXTRACTORS[platform](url, label=label)

    chunk_counts = {}
    for label, video in videos.items():
        video["metadata"]["source"] = video["source"]
        video["metadata"]["url"] = video["url"]

        clear_video_chunks(label)
        chunks = chunk_transcript(
            video["transcript_text"],
            label,
            video["metadata"]
        )
        embed_and_store(chunks)
        chunk_counts[label] = len(chunks)

    print("\n[Ingest] Completed")

    def summary(label):
        video = videos[label]
        return {
            "label": label,
            "source": video["source"],
            "url": video["url"],
            "yt_video_id": video.get("yt_video_id"),
            "metadata": video["metadata"],
            "chunks_stored": chunk_counts[label],
        }

    return {"video_a": summary("A"), "video_b": summary("B")}
