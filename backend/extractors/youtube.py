# This file will do two things
# 1. Pull the transcript using the Supadata transcript API
#    (YouTube blocks transcript requests from cloud servers such as Render,
#    so we go through a hosted API instead of scraping YouTube directly)
# 2. Pull metadata ( views , likes , duration , upload date , etc) using
#    YouTube Data API v3, or yt-dlp when no API key is set (local dev only)

import yt_dlp 
import httpx
import os
import re
import time
from urllib.parse import urlparse , parse_qs
from dotenv import load_dotenv

load_dotenv()

SUPADATA_BASE_URL = "https://api.supadata.ai/v1"
# native = only existing captions, auto = captions or AI-generated fallback
SUPADATA_MODE = os.getenv("SUPADATA_MODE", "auto")
SUPADATA_POLL_INTERVAL = 2      # seconds between async job polls
SUPADATA_POLL_TIMEOUT = 180     # give up on an async job after this many seconds

# Extracts video ID from any Youtube URL format
def extract_video_id(url:str)->str:
    parsed = urlparse(url)
    if parsed.hostname in ("youtu.be",):
        return parsed.path[1:]
    if parsed.hostname in ("www.youtube.com","youtube.com","m.youtube.com"):
        if parsed.path == "/watch":
            return parse_qs(parsed.query)["v"][0]
        if parsed.path.startswith("/shorts/"):
            return parsed.path.split("/shorts/")[1].split("/")[0]
    raise ValueError(f"Could not extract video ID from URL:{url}")

def _supadata_error(resp: httpx.Response) -> str:
    try:
        body = resp.json()
        return f"{body.get('error', resp.status_code)}: {body.get('message', '')} {body.get('details', '')}".strip()
    except Exception:
        return f"HTTP {resp.status_code}: {resp.text[:200]}"

# Return list of segments [{text,start,duration}] (start/duration in seconds)
def get_transcript(video_id: str)-> list[dict]:
    api_key = os.getenv("SUPADATA_API_KEY")
    if not api_key:
        raise ValueError("SUPADATA_API_KEY is not set - cannot fetch YouTube transcript")

    headers = {"x-api-key": api_key}
    params = {
        "url": f"https://www.youtube.com/watch?v={video_id}",
        "lang": "en",          # falls back to the first available language
        "text": "false",
        "mode": SUPADATA_MODE,
    }

    with httpx.Client(headers=headers, timeout=60) as client:
        resp = client.get(f"{SUPADATA_BASE_URL}/transcript", params=params)

        # 202 = transcript is being generated asynchronously, poll the job
        if resp.status_code == 202:
            job_id = resp.json().get("jobId")
            print(f"[YouTube] Supadata job {job_id} started, polling...")
            deadline = time.time() + SUPADATA_POLL_TIMEOUT
            while True:
                if time.time() > deadline:
                    raise ValueError(f"Transcript job {job_id} timed out")
                time.sleep(SUPADATA_POLL_INTERVAL)
                job = client.get(f"{SUPADATA_BASE_URL}/transcript/{job_id}")
                if job.status_code != 200:
                    raise ValueError(f"Transcript job failed: {_supadata_error(job)}")
                data = job.json()
                status = data.get("status")
                if status == "completed":
                    break
                if status in ("failed", "error"):
                    raise ValueError(f"Transcript job failed: {data.get('error') or data}")
        elif resp.status_code == 200:
            data = resp.json()
        else:
            raise ValueError(f"Could not fetch transcript for {video_id}: {_supadata_error(resp)}")

    content = data.get("content") or []
    if isinstance(content, str):
        content = [{"text": content, "offset": 0, "duration": 0}]

    segments = []
    for chunk in content:
        text = (chunk.get("text") or "").strip()
        if not text:
            continue
        segments.append({
            "text": text,
            "start": round(chunk.get("offset", 0) / 1000, 2),       # ms -> s
            "duration": round(chunk.get("duration", 0) / 1000, 2),  # ms -> s
        })

    if not segments:
        raise ValueError(f"No transcript available for video: {video_id}")

    print(f"[YouTube] Got {len(segments)} transcript segments via Supadata (lang={data.get('lang')})")
    return segments

# Converts ISO 8601 duration (e.g. PT1H2M3S) to seconds
def parse_iso_duration(value: str) -> int:
    m = re.fullmatch(r"P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", value or "")
    if not m:
        return 0
    days, hours, minutes, seconds = (int(x) if x else 0 for x in m.groups())
    return days * 86400 + hours * 3600 + minutes * 60 + seconds


# help to get real data through YouTube Data API v3
def get_yt_api_stats(video_id: str, api_key:str)->dict:
    url = (
        f"https://www.googleapis.com/youtube/v3/videos"
        f"?part=statistics,snippet,contentDetails&id={video_id}&key={api_key}"
    )
    resp = httpx.get(url,timeout=10)
    data = resp.json()

    if not data.get("items"):
        return {}
    
    stats = data["items"][0]["statistics"]
    snippet = data["items"][0]["snippet"]
    content_details = data["items"][0].get("contentDetails",{})

    return {
        "views": int(stats.get("viewCount",0)),
        "likes": int(stats.get("likeCount",0)),
        "comments": int(stats.get("commentCount",0)),
        "title": snippet.get("title",""),
        "creator": snippet.get("channelTitle",""),
        "upload_date": snippet.get("publishedAt",'')[:10],
        "hashtags":snippet.get("tags",[]),
        "description":snippet.get("description","")[:500],
        "thumbnail":snippet.get("thumbnails",{}).get("high",{}).get("url",""),
        "duration": parse_iso_duration(content_details.get("duration","")),
    }


# uses yt-dlp to pull video metadata without downloading 
def get_metadata(url:str)->dict:
    ydl_opts = {
        "quiet":True,
        "skip_download":True,
    }

    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url,download=False)

    return {
        "title":info.get("title",""),
        "creator": info.get("uploader", ""),
        "channel_url": info.get("channel_url", ""),
        "upload_date": info.get("upload_date", ""),
        "duration": info.get("duration", 0),
        "views": info.get("view_count",0) or 0,
        "likes": info.get("like_count",0) or 0,
        "comments": info.get("comment_count",0) or 0,
        "hashtags": info.get("tags", []),
        "description":info.get("description",""[:500]),
        "thumbnail":info.get("thumbnail",""),
    }

# return transcript and metadata combined
def extract_youtube(url:str, label:str="A")->dict:
    video_id = extract_video_id(url)
    print(f"[YouTube] Extracting video_id: {video_id}")

    transcript_raw = get_transcript(video_id)

    transcript_text = " ".join([seg["text"] for seg in transcript_raw])
    transcript_with_timestamps = [
        {
            "text":seg["text"],
            "start":round(seg["start"],2),
            "end":round(seg["start"]+seg["duration"],2),
        }
        for seg in transcript_raw
    ]

    api_key = os.getenv("YOUTUBE_API_KEY")
    if api_key:
        print("[YouTube] Using YouTube Data Api v3 for stats")
        # yt-dlp is not used here: YouTube blocks it from cloud servers
        metadata = get_yt_api_stats(video_id,api_key)
    else:
        print("[YouTube] Using yt-dlp (likes/comments may be 0)")
        metadata = get_metadata(url)

    views = metadata.get("views",0)
    likes = metadata.get("likes",0)
    comments = metadata.get("comments",0)
    metadata["engagement_rate"]=(
        round((likes+comments)/views*100,4) if views>0 else 0
    )

    return {
        "video_id":label,
        "source":"youtube",
        "url":url,
        "yt_video_id":video_id,
        "transcript_text":transcript_text,
        "transcript_segments":transcript_with_timestamps,
        "metadata":metadata,
    }

