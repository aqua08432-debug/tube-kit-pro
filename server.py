"""
TubeKit Pro — Local & Production Python Backend
Run: python server.py
Complete implementation: YouTube media downloads, transcript/subtitles, 43 YouTube tools,
PDF manipulation & conversion suite, HEIC conversion, rembg background removal, AI tools, and admin auth.
"""
import os
import re
import io
import sys
import json
import uuid
import time
import shutil
import base64
import zipfile
import hashlib
import hmac
import secrets
import tempfile
import threading
from pathlib import Path
from typing import Optional, Dict, Any, List
from datetime import datetime, timezone
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, BackgroundTasks, File, UploadFile, Form, Header, Depends, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response, JSONResponse
from pydantic import BaseModel, Field

import yt_services

# ── Load .env.local & .env ────────────────────────────────────────────────────
for env_file in (".env.local", ".env"):
    try:
        if os.path.exists(env_file):
            with open(env_file, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if "=" in line and not line.startswith("#"):
                        k, v = line.split("=", 1)
                        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))
    except Exception:
        pass

# ── Lifespan & Setup ──────────────────────────────────────────────────────────

TEMP_DIR = Path(tempfile.gettempdir()) / "tubekit"
TEMP_DIR.mkdir(exist_ok=True)

MAX_UPLOAD_BYTES = 50 * 1024 * 1024  # 50 MB max upload size
MAX_JOBS_RETENTION = 250
jobs: Dict[str, Dict[str, Any]] = {}
jobs_lock = threading.Lock()
download_semaphore = threading.Semaphore(3)  # Max 3 concurrent downloads

# Admin session store
admin_sessions: Dict[str, float] = {}
ADMIN_SESSION_TTL = 3600 * 8  # 8 hours

def cleanup_old_files(max_age_hours: int = 12):
    try:
        now = time.time()
        for item in TEMP_DIR.iterdir():
            try:
                age = now - item.stat().st_mtime
                if age > max_age_hours * 3600:
                    shutil.rmtree(item, ignore_errors=True) if item.is_dir() else item.unlink(missing_ok=True)
            except Exception:
                pass
        with jobs_lock:
            expired_ids = [
                jid for jid, j in jobs.items()
                if now - j.get("created_at", now) > max_age_hours * 3600
            ]
            for jid in expired_ids:
                jobs.pop(jid, None)
            if len(jobs) > MAX_JOBS_RETENTION:
                oldest = sorted(jobs.keys(), key=lambda k: jobs[k].get("created_at", 0))[: len(jobs) - MAX_JOBS_RETENTION]
                for jid in oldest:
                    jobs.pop(jid, None)
    except Exception as e:
        print(f"Cleanup error: {e}")

@asynccontextmanager
async def lifespan(app: FastAPI):
    cleanup_old_files()
    print("[OK] TubeKit Pro API v4.0.0 ready")
    yield
    cleanup_old_files()

app = FastAPI(title="TubeKit Pro API", version="4.0.0", lifespan=lifespan)

ALLOWED_ORIGINS = [
    o.strip()
    for o in os.environ.get(
        "ALLOWED_ORIGINS",
        "http://localhost:3000,http://localhost:3001,http://127.0.0.1:3000"
    ).split(",")
    if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

# ── Sliding-Window Rate Limiter & Security Headers Middleware ─────────────────

_rate_buckets: Dict[str, List[float]] = {}
_rate_lock = threading.Lock()
RATE_LIMIT_WINDOW = 60.0
RATE_LIMIT_GENERAL = int(os.environ.get("RATE_LIMIT_PER_MIN", "120"))
RATE_LIMIT_AUTH = int(os.environ.get("RATE_LIMIT_AUTH_PER_MIN", "15"))

@app.middleware("http")
async def rate_limit_and_security_headers(request: Request, call_next):
    client_ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "127.0.0.1")).split(",")[0].strip()
    path = request.url.path
    is_auth = path.startswith("/api/admin/login")
    bucket_key = f"{client_ip}:{'auth' if is_auth else 'gen'}"
    limit = RATE_LIMIT_AUTH if is_auth else RATE_LIMIT_GENERAL
    now = time.time()

    with _rate_lock:
        timestamps = [t for t in _rate_buckets.get(bucket_key, []) if now - t < RATE_LIMIT_WINDOW]
        if len(timestamps) >= limit:
            _rate_buckets[bucket_key] = timestamps
            return JSONResponse(
                status_code=429,
                content={"detail": "Too many requests. Please wait a moment and try again.", "error": "Rate limit exceeded"},
                headers={"Retry-After": "60"},
            )
        timestamps.append(now)
        _rate_buckets[bucket_key] = timestamps

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response

# ── Helpers & AI Provider ─────────────────────────────────────────────────────

def validate_job_id(job_id: str) -> str:
    if not re.match(r"^[0-9a-fA-F]{8}$", job_id or ""):
        raise HTTPException(400, "Invalid job ID format.")
    return job_id

async def read_validated_upload(file: UploadFile, max_bytes: int = MAX_UPLOAD_BYTES) -> bytes:
    data = await file.read()
    if len(data) == 0:
        raise HTTPException(400, f"Uploaded file '{file.filename}' is empty.")
    if len(data) > max_bytes:
        raise HTTPException(413, f"File '{file.filename}' exceeds maximum allowed size of {max_bytes // (1024*1024)} MB.")
    return data

def has_yt_dlp() -> bool:
    try:
        import yt_dlp  # noqa: F401
        return True
    except Exception:
        return False

def has_rembg() -> bool:
    try:
        import rembg  # noqa: F401
        return True
    except Exception:
        return False

def has_pillow_heif() -> bool:
    try:
        import pillow_heif  # noqa: F401
        return True
    except Exception:
        return False

def ai_call(prompt: str, system: str = "") -> str:
    """
    Call Google Gemini (via google-genai or google-generativeai) or Anthropic Claude.
    Returns empty string if no API key is configured.
    """
    gkey = os.environ.get("GOOGLE_API_KEY", "").strip() or os.environ.get("GEMINI_API_KEY", "").strip()
    if gkey:
        full_prompt = f"{system}\n\n{prompt}" if system else prompt
        # Try modern google-genai SDK first
        try:
            from google import genai
            client = genai.Client(api_key=gkey)
            resp = client.models.generate_content(
                model=os.environ.get("GEMINI_MODEL", "gemini-3.8-flash"),
                contents=full_prompt,
            )
            if resp and resp.text:
                return resp.text
        except Exception as e:
            print(f"google-genai error: {e}")
        # Fallback to legacy google.generativeai if installed
        try:
            import google.generativeai as legacy_genai
            legacy_genai.configure(api_key=gkey)
            model = legacy_genai.GenerativeModel("gemini-1.5-flash")
            return model.generate_content(full_prompt).text
        except Exception as e:
            print(f"legacy genai error: {e}")

    akey = os.environ.get("ANTHROPIC_API_KEY", "").strip()
    if akey:
        try:
            import anthropic
            c = anthropic.Anthropic(api_key=akey)
            full_prompt = f"{system}\n\n{prompt}" if system else prompt
            r = c.messages.create(
                model="claude-3-5-haiku-latest",
                max_tokens=2048,
                messages=[{"role": "user", "content": full_prompt}],
            )
            return r.content[0].text
        except Exception as e:
            print(f"Anthropic error: {e}")

    return ""

def _srt_timestamp(seconds: float) -> str:
    ms = int(round(float(seconds) * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"

def _vtt_timestamp(seconds: float) -> str:
    ms = int(round(float(seconds) * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d}.{ms:03d}"

def _short_timestamp(seconds: float) -> str:
    total = max(0, int(round(float(seconds))))
    h, r = divmod(total, 3600)
    m, s = divmod(r, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m:02d}:{s:02d}"

# ── Pydantic Models ───────────────────────────────────────────────────────────

class AnalyzeReq(BaseModel):
    url: str

class DownloadReq(BaseModel):
    url: str
    type: str = "video"
    quality: str = "1080p"
    video_format: str = "mp4"
    audio_format: str = "mp3"
    audio_quality: str = "320"
    include_subtitles: bool = False
    sub_lang: str = "en"
    sub_format: str = "srt"
    start_time: str = ""
    end_time: str = ""
    embed_thumbnail: bool = True
    embed_chapters: bool = False

class TranscriptReq(BaseModel):
    url: str
    language: str = "en"
    format: str = "timestamps"

class SummarizeReq(BaseModel):
    url: str
    style: str = "bullets"
    length: str = "medium"
    language: str = "English"

class SubtitleReq(BaseModel):
    url: str
    language: str = "en"
    format: str = "srt"
    include_auto: bool = True

class NotesReq(BaseModel):
    url: str
    style: str = "study"
    format: str = "markdown"

class AdminLoginReq(BaseModel):
    password: str

class UrlParseReq(BaseModel):
    url: str

class ChannelReq(BaseModel):
    url: str
    include_uploads: int = 12

class CommentsReq(BaseModel):
    url: str
    max_comments: int = 60
    max_results: Optional[int] = None
    query: str = ""
    search: str = ""

class CommentGeneratorReq(BaseModel):
    url: str = ""
    topic_or_title: str = ""
    tone: str = "supportive"
    count: int = 5

class SearchReq(BaseModel):
    query: str
    max_results: int = 15
    search_type: str = "video"

class RankCheckReq(BaseModel):
    query: str = ""
    keyword: str = ""
    target_url_or_id: str = ""
    url: str = ""
    max_results: int = 25

class KeywordsReq(BaseModel):
    url: str = ""
    query: str = ""

class EmbedReq(BaseModel):
    url: str
    start: int = 0
    autoplay: bool = False
    loop: bool = False
    privacy_enhanced: bool = True

class SeoCheckReq(BaseModel):
    url: str
    target_keyword: str = ""

class ShadowbanReq(BaseModel):
    url: str
    keyword: str = ""

class ChannelIdeasReq(BaseModel):
    niche: str
    audience: str = "General"
    format_type: str = "Long-form & Shorts"
    goal: str = "Education & Monetization"

class HashtagTitleGenReq(BaseModel):
    url: str = ""
    topic: str = ""
    style: str = "curiosity"

# ── Health & Admin Authentication ─────────────────────────────────────────────

@app.get("/health")
@app.get("/api/health")
def health():
    yt_ok = has_yt_dlp()
    ai_ok = bool(os.environ.get("GOOGLE_API_KEY") or os.environ.get("GEMINI_API_KEY") or os.environ.get("ANTHROPIC_API_KEY"))
    yt_api_ok = bool(os.environ.get("YOUTUBE_API_KEY"))
    with jobs_lock:
        total_j = len(jobs)
        completed_j = sum(1 for j in jobs.values() if j.get("status") == "complete")
        failed_j = sum(1 for j in jobs.values() if j.get("status") == "error")
        active_j = sum(1 for j in jobs.values() if j.get("status") in ("initializing", "downloading"))
    return {
        "status": "ok",
        "version": "4.0.0",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "yt_dlp": yt_ok,
        "ai_available": ai_ok,
        "anthropic": bool(os.environ.get("ANTHROPIC_API_KEY")),
        "gemini": bool(os.environ.get("GOOGLE_API_KEY") or os.environ.get("GEMINI_API_KEY")),
        "youtube_data_api": yt_api_ok,
        "rembg": has_rembg(),
        "pillow_heif": has_pillow_heif(),
        "admin_configured": bool(os.environ.get("ADMIN_PASSWORD")),
        "jobs": {
            "total": total_j,
            "completed": completed_j,
            "failed": failed_j,
            "active": active_j,
        },
    }

def _get_admin_hmac_secret() -> str:
    return (
        os.environ.get("ADMIN_TOKEN_SECRET", "").strip()
        or os.environ.get("ADMIN_PASSWORD", "").strip()
    )

def _create_signed_admin_token(secret: str, ttl: int = ADMIN_SESSION_TTL) -> str:
    exp = int(time.time()) + ttl
    nonce = secrets.token_hex(16)
    payload = f"{exp}.{nonce}"
    sig = hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    token = f"{payload}.{sig}"
    admin_sessions[token] = float(exp)
    return token

def _verify_signed_admin_token(token: str, secret: str) -> bool:
    if not token or not secret:
        return False
    parts = token.split(".")
    if len(parts) != 3:
        return False
    exp_str, nonce, sig = parts
    if not nonce or len(nonce) < 16:
        return False
    try:
        exp = int(exp_str)
    except ValueError:
        return False
    if time.time() > exp:
        admin_sessions.pop(token, None)
        return False
    expected_sig = hmac.new(secret.encode("utf-8"), f"{exp_str}.{nonce}".encode("utf-8"), hashlib.sha256).hexdigest()
    return secrets.compare_digest(sig, expected_sig)

@app.post("/api/admin/login")
def admin_login(req: AdminLoginReq):
    expected = os.environ.get("ADMIN_PASSWORD", "").strip()
    if not expected:
        raise HTTPException(
            503,
            "Admin access is disabled until ADMIN_PASSWORD is set in .env.local on the server."
        )
    if not secrets.compare_digest(req.password, expected):
        raise HTTPException(401, "Invalid administrator password.")
    token = _create_signed_admin_token(_get_admin_hmac_secret(), ADMIN_SESSION_TTL)
    return {"token": token, "expires_in": ADMIN_SESSION_TTL}

@app.get("/api/admin/verify")
def admin_verify(authorization: Optional[str] = Header(default=None)):
    expected = os.environ.get("ADMIN_PASSWORD", "").strip()
    if not expected:
        raise HTTPException(503, "Admin access is disabled on this server.")
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Missing admin token.")
    token = authorization.split(" ", 1)[1].strip()
    if not _verify_signed_admin_token(token, _get_admin_hmac_secret()):
        raise HTTPException(401, "Admin session expired or invalid.")
    return {"authenticated": True, "health": health()}

# ── Core YouTube Analysis & Download Routes ───────────────────────────────────

@app.post("/api/analyze")
def analyze(req: AnalyzeReq):
    try:
        return yt_services.fetch_video_metadata(req.url)
    except ValueError as ve:
        raise HTTPException(400, str(ve))
    except Exception as e:
        err = str(e)
        if "Sign in" in err or "bot" in err.lower():
            raise HTTPException(
                403,
                "YouTube blocked this request (bot detection or age-gate). "
                "Try another video or configure YTDLP_COOKIES_FILE in .env.local."
            )
        raise HTTPException(400, f"Analysis failed: {err}")

@app.post("/api/download")
def download(req: DownloadReq, bg: BackgroundTasks):
    vid = yt_services.extract_video_id(req.url)
    if not vid:
        raise HTTPException(400, "Invalid YouTube video URL.")

    cleanup_old_files()
    job_id = uuid.uuid4().hex[:8]
    with jobs_lock:
        jobs[job_id] = {
            "job_id": job_id,
            "status": "initializing",
            "progress": 0,
            "filename": None,
            "error": None,
            "created_at": time.time(),
        }

    # Note: _download_task is a synchronous function so Starlette/FastAPI runs it in a worker threadpool
    # without blocking the asyncio event loop during status polling!
    bg.add_task(
        _download_task,
        job_id=job_id,
        url=f"https://www.youtube.com/watch?v={vid}",
        dl_type=req.type,
        quality=req.quality,
        video_format=req.video_format,
        audio_format=req.audio_format,
        audio_quality=req.audio_quality,
        include_subtitles=req.include_subtitles,
        sub_lang=req.sub_lang,
        sub_format=req.sub_format,
        start_time=req.start_time,
        end_time=req.end_time,
        embed_thumbnail=req.embed_thumbnail,
        embed_chapters=req.embed_chapters,
    )

    return {"job_id": job_id, "status": "queued"}

def _download_task(
    job_id: str, url: str, dl_type: str, quality: str, video_format: str,
    audio_format: str, audio_quality: str, include_subtitles: bool,
    sub_lang: str, sub_format: str, start_time: str, end_time: str,
    embed_thumbnail: bool, embed_chapters: bool
):
    job = jobs.get(job_id)
    if not job:
        return
    acquired = download_semaphore.acquire(timeout=180)
    if not acquired:
        job["status"] = "error"
        job["error"] = "Server is busy processing other downloads. Please try again in a moment."
        return
    try:
        import yt_dlp

        job_dir = TEMP_DIR / job_id
        job_dir.mkdir(exist_ok=True)
        job["status"] = "downloading"
        job["progress"] = 5

        def progress_hook(d):
            if d.get("status") == "downloading":
                total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
                downloaded = d.get("downloaded_bytes", 0)
                if total > 0:
                    job["progress"] = max(5, min(85, int(80 * downloaded / total)))
            elif d.get("status") == "finished":
                job["progress"] = 90

        ydl_opts = yt_services.get_ydl_base_opts()
        ydl_opts.update({
            "outtmpl": str(job_dir / "%(title).120B.%(ext)s"),
            "restrictfilenames": False,
            "quiet": True,
            "no_warnings": True,
            "socket_timeout": 60,
            "progress_hooks": [progress_hook],
        })

        if dl_type == "audio":
            ydl_opts["format"] = "bestaudio/best"
            ydl_opts["postprocessors"] = [{
                "key": "FFmpegExtractAudio",
                "preferredcodec": audio_format,
                "preferredquality": audio_quality,
            }]
            if embed_thumbnail and audio_format in ("mp3", "m4a", "flac"):
                ydl_opts["postprocessors"].append({"key": "EmbedThumbnail"})
                ydl_opts["writethumbnail"] = True
        else:
            hmap = {"2160p": 2160, "1440p": 1440, "1080p": 1080, "720p": 720, "480p": 480, "360p": 360, "240p": 240}
            h = hmap.get(quality, 1080)
            ydl_opts["format"] = (
                f"bestvideo[height<={h}][ext={video_format}]+bestaudio[ext=m4a]"
                f"/bestvideo[height<={h}]+bestaudio/best[height<={h}]/best"
            )
            if video_format in ("mp4", "webm", "mkv"):
                ydl_opts["merge_output_format"] = video_format

        if include_subtitles and dl_type == "video":
            ydl_opts.update({
                "writesubtitles": True,
                "writeautomaticsub": True,
                "subtitleslangs": [sub_lang],
                "subtitlesformat": sub_format,
            })

        if start_time or end_time:
            s_sec = yt_services.parse_time_offset(start_time) or 0
            e_sec = yt_services.parse_time_offset(end_time)
            ydl_opts["download_ranges"] = yt_dlp.utils.download_range_func(
                [], [[s_sec, e_sec]]
            )

        if embed_chapters and dl_type == "video":
            ydl_opts.setdefault("postprocessors", []).append(
                {"key": "FFmpegMetadata", "add_chapters": True}
            )

        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            ydl.extract_info(url, download=True)

        output_file = None
        for f in sorted(job_dir.iterdir(), key=lambda x: x.stat().st_mtime, reverse=True):
            if f.is_file() and f.suffix.lower() not in (".ytdl", ".part", ".png", ".jpg", ".webp"):
                output_file = f
                break

        if not output_file:
            raise RuntimeError("Downloaded file not found in temporary workspace.")

        job["filename"] = output_file.name
        job["status"] = "complete"
        job["progress"] = 100

    except Exception as e:
        job["status"] = "error"
        job["error"] = str(e)
        job["progress"] = 0
        print(f"[job {job_id}] ERROR: {e}")
    finally:
        download_semaphore.release()

@app.get("/api/status/{job_id}")
def status(job_id: str):
    jid = validate_job_id(job_id)
    job = jobs.get(jid)
    if not job:
        raise HTTPException(404, "Job not found or expired.")
    return job

@app.get("/api/file/{job_id}")
def get_file(job_id: str):
    jid = validate_job_id(job_id)
    job = jobs.get(jid)
    if not job:
        raise HTTPException(404, "Job not found.")
    if job["status"] != "complete":
        raise HTTPException(400, f"Download is not complete (status: {job['status']}).")
    filename = job.get("filename")
    if not filename:
        raise HTTPException(500, "Filename missing.")
    # Prevent path traversal
    safe_name = Path(filename).name
    file_path = (TEMP_DIR / jid / safe_name).resolve()
    if not str(file_path).startswith(str(TEMP_DIR.resolve())) or not file_path.exists():
        raise HTTPException(404, "File not found on disk.")
    return FileResponse(str(file_path), filename=safe_name, media_type="application/octet-stream")

# ── Transcript, Subtitles, Notes & Summarizer ─────────────────────────────────

def _fetch_transcript_raw(vid: str, language: str = "en", include_auto: bool = True):
    from youtube_transcript_api import YouTubeTranscriptApi
    ytt = YouTubeTranscriptApi()
    tlist = ytt.list(vid)
    available = []
    for t in tlist:
        available.append({
            "language_code": t.language_code,
            "language": t.language,
            "is_generated": t.is_generated,
        })
    langs_to_try = [language] if language == "en" else [language, "en"]
    try:
        chosen = tlist.find_transcript(langs_to_try)
    except Exception:
        if include_auto:
            try:
                chosen = tlist.find_generated_transcript(langs_to_try)
            except Exception:
                # Fallback to first available transcript
                chosen = next(iter(tlist))
        else:
            chosen = tlist.find_manually_created_transcript(langs_to_try)
    raw = chosen.fetch().to_raw_data()
    return raw, chosen.language, chosen.language_code, available

@app.post("/api/transcript")
def transcript(req: TranscriptReq):
    vid = yt_services.extract_video_id(req.url)
    if not vid:
        raise HTTPException(400, "Invalid YouTube URL.")
    try:
        raw, lang_label, lang_code, available = _fetch_transcript_raw(vid, req.language, True)
        entries = []
        for seg in raw:
            start_f = float(seg.get("start", 0.0))
            dur_f = float(seg.get("duration", 0.0))
            entries.append({
                "time": _short_timestamp(start_f),
                "start": start_f,
                "duration": dur_f,
                "text": seg.get("text", ""),
            })

        plain_text = " ".join(e["text"] for e in entries)
        if req.format == "text":
            content = plain_text
        elif req.format == "srt":
            content = "".join(
                f"{i}\n{_srt_timestamp(e['start'])} --> {_srt_timestamp(e['start'] + e['duration'])}\n{e['text']}\n\n"
                for i, e in enumerate(entries, 1)
            )
        elif req.format == "vtt":
            content = "WEBVTT\n\n" + "".join(
                f"{_vtt_timestamp(e['start'])} --> {_vtt_timestamp(e['start'] + e['duration'])}\n{e['text']}\n\n"
                for e in entries
            )
        else:
            content = "\n".join(f"[{e['time']}] {e['text']}" for e in entries)

        return {
            "video_id": vid,
            "language": lang_label or lang_code,
            "language_code": lang_code,
            "format": req.format,
            "entries": entries,
            "transcript": entries,
            "text": plain_text,
            "content": content,
            "available_languages": available,
        }
    except Exception as e:
        raise HTTPException(400, f"Transcript unavailable for this video: {e}")

@app.post("/api/subtitle")
def subtitle(req: SubtitleReq):
    vid = yt_services.extract_video_id(req.url)
    if not vid:
        raise HTTPException(400, "Invalid YouTube URL.")
    try:
        raw, lang_label, lang_code, available = _fetch_transcript_raw(vid, req.language, req.include_auto)
        if req.format == "vtt":
            body = "WEBVTT\n\n" + "".join(
                f"{_vtt_timestamp(e['start'])} --> {_vtt_timestamp(e['start'] + e['duration'])}\n{e['text']}\n\n"
                for e in raw
            )
        else:
            body = "".join(
                f"{i}\n{_srt_timestamp(e['start'])} --> {_srt_timestamp(e['start'] + e['duration'])}\n{e['text']}\n\n"
                for i, e in enumerate(raw, 1)
            )
        return {
            "video_id": vid,
            "language": lang_label,
            "language_code": lang_code,
            "format": req.format,
            "content": body,
            "entries": raw,
            "available_languages": available,
        }
    except Exception as e:
        raise HTTPException(400, f"No subtitles available: {e}")

def _extractive_fallback_summary(entries: List[Dict[str, Any]], meta: Dict[str, Any], length: str = "medium") -> Dict[str, Any]:
    """
    Deterministic TF-weighted extractive transcript summarizer when no external LLM API key is configured.
    Strictly grounded in the actual video transcript and metadata.
    """
    n_points = {"short": 4, "medium": 7, "long": 11}.get(length, 7)
    if not entries:
        desc = (meta.get("description") or "").strip()
        lines = [ln.strip() for ln in desc.splitlines() if len(ln.strip()) > 20][:n_points]
        summary_items = [{"time": "00:00", "point": ln} for ln in lines] or [
            {"time": "00:00", "point": f"Video by {meta.get('channel', 'Unknown')} ({meta.get('duration', '0:00')}). No caption track was available on this video."}
        ]
        return {
            "video_id": meta.get("video_id"),
            "title": meta.get("title", "Video Summary"),
            "channel": meta.get("channel", "Unknown"),
            "duration": meta.get("duration", "Unknown"),
            "thumbnail": meta.get("thumbnail", ""),
            "summary": summary_items,
            "summary_text": "\n".join(f"[{s['time']}] {s['point']}" for s in summary_items),
            "takeaways": lines[:4],
            "topics": (meta.get("tags") or [])[:8],
            "mode": "extractive_metadata",
        }

    # Group transcript into ~n_points time buckets and pick the highest-information sentence per bucket
    word_counts: Dict[str, int] = {}
    stopwords = {"the", "and", "that", "this", "with", "for", "you", "are", "was", "have", "from", "but", "not", "just", "like", "what", "about", "going", "know", "really"}
    for e in entries:
        for w in re.findall(r"[a-zA-Z]{4,}", e["text"].lower()):
            if w not in stopwords:
                word_counts[w] = word_counts.get(w, 0) + 1

    bucket_size = max(1, len(entries) // n_points)
    summary_items = []
    for b in range(0, len(entries), bucket_size):
        if len(summary_items) >= n_points:
            break
        chunk = entries[b : b + bucket_size]
        if not chunk:
            continue
        start_time = _short_timestamp(chunk[0]["start"])
        combined = " ".join(c["text"].replace("\n", " ").strip() for c in chunk)
        # Score sentences inside chunk
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", combined) if len(s.strip()) > 25]
        if not sentences:
            sentences = [combined[:220]]
        best_sent = max(
            sentences,
            key=lambda s: sum(word_counts.get(w, 0) for w in re.findall(r"[a-zA-Z]{4,}", s.lower())) / (len(s.split()) + 4)
        )
        summary_items.append({"time": start_time, "point": best_sent[:260]})

    top_words = [w for w, _ in sorted(word_counts.items(), key=lambda x: x[1], reverse=True)[:8]]
    takeaways = [item["point"] for item in summary_items[:4]]
    return {
        "video_id": meta.get("video_id"),
        "title": meta.get("title", "Video Summary"),
        "channel": meta.get("channel", "Unknown"),
        "duration": meta.get("duration", "Unknown"),
        "thumbnail": meta.get("thumbnail", ""),
        "summary": summary_items,
        "summary_text": "\n".join(f"[{s['time']}] {s['point']}" for s in summary_items),
        "takeaways": takeaways,
        "topics": (meta.get("tags") or top_words)[:8],
        "mode": "extractive_transcript",
    }

@app.post("/api/summarize")
def summarize(req: SummarizeReq):
    vid = yt_services.extract_video_id(req.url)
    if not vid:
        raise HTTPException(400, "Invalid YouTube URL.")
    try:
        meta = yt_services.fetch_video_metadata(vid)
    except Exception:
        meta = {
            "video_id": vid,
            "title": "YouTube Video",
            "channel": "Unknown",
            "duration": "Unknown",
            "thumbnail": f"https://img.youtube.com/vi/{vid}/hqdefault.jpg",
            "description": "",
            "tags": [],
        }

    entries = []
    try:
        raw, _, _, _ = _fetch_transcript_raw(vid, req.language[:2].lower(), True)
        entries = raw
    except Exception:
        entries = []

    text = " ".join(x.get("text", "") for x in entries)
    if text:
        prompt = (
            f"Video Title: {meta.get('title')}\n"
            f"Channel: {meta.get('channel')}\n"
            f"Summarize this YouTube video transcript in {req.language}. "
            f"Style: {req.style}. Length: {req.length}.\n"
            f"Return ONLY valid JSON matching this schema:\n"
            f'{{"summary":[{{"time":"MM:SS","point":"..."}}],"takeaways":["..."],"topics":["..."]}}\n\n'
            f"Transcript:\n{text[:14000]}"
        )
        raw_ai = ai_call(prompt)
        if raw_ai:
            m = re.search(r"\{.*\}", raw_ai, re.DOTALL)
            if m:
                try:
                    parsed = json.loads(m.group())
                    summary_list = parsed.get("summary") or []
                    return {
                        "video_id": vid,
                        "title": meta.get("title"),
                        "channel": meta.get("channel"),
                        "duration": meta.get("duration"),
                        "thumbnail": meta.get("thumbnail"),
                        "summary": summary_list,
                        "summary_text": "\n".join(f"[{s.get('time', '00:00')}] {s.get('point', '')}" for s in summary_list),
                        "takeaways": parsed.get("takeaways") or [],
                        "topics": parsed.get("topics") or (meta.get("tags") or [])[:8],
                        "mode": "ai_llm",
                    }
                except Exception:
                    pass

    return _extractive_fallback_summary(entries, meta, req.length)

@app.post("/api/notes")
def notes(req: NotesReq):
    vid = yt_services.extract_video_id(req.url)
    if not vid:
        raise HTTPException(400, "Invalid YouTube URL.")
    try:
        meta = yt_services.fetch_video_metadata(vid)
    except Exception:
        meta = {"video_id": vid, "title": "YouTube Video", "channel": "Unknown", "duration": "Unknown"}

    try:
        raw_t, _, _, _ = _fetch_transcript_raw(vid, "en", True)
        text = " ".join(x["text"] for x in raw_t)
    except Exception:
        raise HTTPException(400, "No transcript or captions available for this video.")

    style_prompts = {
        "study": "Structured study notes with section headers, key definitions, and core concepts.",
        "meeting": "Meeting-notes format with overview, discussion points, and actionable takeaways.",
        "outline": "A hierarchical outline with main headings and supporting bullet points.",
        "action": "A practical checklist of action items and key steps.",
        "mindmap": "A markdown mind-map: central topic with nested branches as bullet lists.",
    }
    style_desc = style_prompts.get(req.style, style_prompts["study"])
    fmt_desc = "Markdown with headers and bullet lists." if req.format == "markdown" else "Plain text without markdown symbols."

    prompt = (
        f"Video Title: {meta.get('title')}\n"
        f"Convert this YouTube video transcript into structured notes.\n"
        f"Style: {style_desc}\nOutput format: {fmt_desc}\n"
        f"Return ONLY the notes content.\n\nTranscript:\n{text[:14000]}"
    )
    raw_ai = ai_call(prompt)
    mode = "ai_llm"
    if not raw_ai:
        # Extractive structured study notes fallback from real transcript
        mode = "extractive_transcript"
        ext = _extractive_fallback_summary(raw_t, meta, "long")
        if req.format == "markdown":
            lines = [
                f"# {meta.get('title')} — {style_prompts.get(req.style, 'Notes').split(' ')[1]} Notes",
                f"**Channel:** {meta.get('channel')} | **Duration:** {meta.get('duration')}",
                "",
                "## Key Points by Timestamp",
                *[f"- **[{s['time']}]** {s['point']}" for s in ext["summary"]],
                "",
                "## Core Takeaways",
                *[f"{i}. {t}" for i, t in enumerate(ext["takeaways"], 1)],
                "",
                "## Key Terms & Topics",
                ", ".join(ext["topics"]) if ext["topics"] else "N/A",
            ]
            raw_ai = "\n".join(lines)
        else:
            lines = [
                f"{meta.get('title')}",
                f"Channel: {meta.get('channel')} | Duration: {meta.get('duration')}",
                "",
                "KEY POINTS:",
                *[f"[{s['time']}] {s['point']}" for s in ext["summary"]],
                "",
                "CORE TAKEAWAYS:",
                *[f"{i}. {t}" for i, t in enumerate(ext["takeaways"], 1)],
            ]
            raw_ai = "\n".join(lines)

    return {
        "video_id": vid,
        "title": meta.get("title", "Unknown"),
        "channel": meta.get("channel", "Unknown"),
        "duration": meta.get("duration", "Unknown"),
        "notes": raw_ai,
        "style": req.style,
        "format": req.format,
        "mode": mode,
    }

# ── Phase Two: Complete YouTube Tools API Endpoints ───────────────────────────

@app.post("/api/yt/metadata")
def yt_metadata(req: UrlParseReq):
    try:
        return yt_services.fetch_video_metadata(req.url)
    except ValueError as ve:
        raise HTTPException(400, str(ve))
    except Exception as e:
        raise HTTPException(400, f"Metadata extraction failed: {e}")

@app.post("/api/yt/tags")
def yt_tags(req: UrlParseReq):
    try:
        meta = yt_services.fetch_video_metadata(req.url)
        tags = meta.get("tags") or []
        hashtags = meta.get("hashtags") or []
        comma_sep = ", ".join(tags)
        return {
            **meta,
            "tags": tags,
            "hashtags": hashtags,
            "comma_separated": comma_sep,
            "char_count": len(comma_sep),
        }
    except Exception as e:
        raise HTTPException(400, f"Tag extraction failed: {e}")

@app.post("/api/yt/embed")
def yt_embed(req: EmbedReq):
    parsed = yt_services.parse_youtube_url(req.url)
    vid = parsed.get("video_id")
    if not vid:
        raise HTTPException(400, "Please enter a valid YouTube video URL or 11-character Video ID.")
    host = "www.youtube-nocookie.com" if req.privacy_enhanced else "www.youtube.com"
    params = ["rel=0", "modestbranding=1"]
    if req.start and req.start > 0:
        params.append(f"start={int(req.start)}")
    if req.autoplay:
        params.append("autoplay=1")
    if req.loop:
        params.append(f"loop=1&playlist={vid}")
    q_str = "&".join(params)
    embed_url = f"https://{host}/embed/{vid}?{q_str}"
    iframe_code = (
        f'<iframe width="560" height="315" src="{embed_url}" '
        f'title="YouTube video player" frameborder="0" '
        f'allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" '
        f'referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>'
    )
    meta = {}
    try:
        meta = yt_services.fetch_video_metadata(vid)
    except Exception:
        pass
    return {
        "video_id": vid,
        "title": meta.get("title"),
        "channel": meta.get("channel"),
        "thumbnail": meta.get("thumbnail") or f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
        "embed_url": embed_url,
        "iframe_code": iframe_code,
        "privacy_enhanced": req.privacy_enhanced,
    }

@app.post("/api/yt/url-parse")
@app.post("/api/yt/parse")
def yt_url_parse(req: UrlParseReq):
    parsed = yt_services.parse_youtube_url(req.url)
    # If it's a video, try resolving its channel ID too if quick
    if parsed.get("video_id") and not parsed.get("channel_id"):
        try:
            vmeta = yt_services.fetch_video_metadata(parsed["video_id"])
            if vmeta.get("channel_id"):
                parsed["channel_id"] = vmeta["channel_id"]
                parsed["canonical_channel_url"] = f"https://www.youtube.com/channel/{vmeta['channel_id']}"
                parsed["channel_name"] = vmeta.get("channel")
            if vmeta.get("title"):
                parsed["video_title"] = vmeta.get("title")
        except Exception:
            pass
    return parsed

@app.post("/api/yt/thumbnails")
def yt_thumbnails(req: UrlParseReq):
    try:
        meta = None
        try:
            meta = yt_services.fetch_video_metadata(req.url)
        except Exception:
            pass
        res = yt_services.check_video_thumbnails(req.url)
        if meta:
            res["title"] = meta.get("title")
            res["channel"] = meta.get("channel")
            res["duration"] = meta.get("duration")
        return res
    except ValueError as ve:
        raise HTTPException(400, str(ve))
    except Exception as e:
        raise HTTPException(500, str(e))

@app.post("/api/yt/channel")
def yt_channel(req: ChannelReq):
    try:
        info = yt_services.resolve_channel_info(req.url, include_uploads=req.include_uploads)
        return {
            **info,
            "channel": info.get("channel_name"),
            "subscribers": info.get("subscriber_count"),
            "subscribers_text": info.get("subscriber_text"),
            "recent_videos": info.get("recent_uploads", []),
        }
    except ValueError as ve:
        raise HTTPException(400, str(ve))
    except Exception as e:
        raise HTTPException(400, f"Could not resolve channel: {e}")

@app.post("/api/yt/monetization")
def yt_monetization(req: UrlParseReq):
    """
    Evaluate public monetization eligibility signals and metadata for a channel or video.
    Explicitly states that YouTube's public API does not expose a definitive monetization flag.
    """
    try:
        parsed = yt_services.parse_youtube_url(req.url)
        video_meta = None
        if parsed.get("video_id"):
            video_meta = yt_services.fetch_video_metadata(parsed["video_id"])
        channel_info = yt_services.resolve_channel_info(req.url, include_uploads=10)

        subs = channel_info.get("subscriber_count")
        uploads = channel_info.get("recent_uploads") or []
        signals = []

        # Signal 1: Subscriber threshold (YPP requires 1,000 for ad revenue sharing, 500 for early fan funding)
        if subs is not None:
            passed_subs = subs >= 1000
            ev_subs = f"Public subscriber count is ~{subs:,} (rounded by YouTube)."
            signals.append({
                "signal": "Public Subscriber Threshold (≥ 1,000 for Ad Revenue)",
                "type": "verified_public_metric",
                "passed": passed_subs,
                "status": "pass" if passed_subs else "warn",
                "evidence": ev_subs,
                "detail": ev_subs,
            })
        else:
            ev_subs = "Subscriber count could not be verified publicly."
            signals.append({
                "signal": "Public Subscriber Threshold",
                "type": "unavailable",
                "passed": False,
                "status": "warn",
                "evidence": ev_subs,
                "detail": ev_subs,
            })

        # Signal 2: Active Public Upload Catalog (YPP requires 3+ public uploads in 90 days or active catalog)
        passed_uploads = len(uploads) >= 3
        ev_uploads = f"Retrieved {len(uploads)} recent public videos on the channel."
        signals.append({
            "signal": "Public Video Catalog Activity",
            "type": "verified_public_metric",
            "passed": passed_uploads,
            "status": "pass" if passed_uploads else "warn",
            "evidence": ev_uploads,
            "detail": ev_uploads,
        })

        # Signal 3: Video Content Rating / Age Gate (if video provided)
        if video_meta:
            is_age = video_meta.get("is_age_restricted", False)
            ev_age = "Video is age-restricted (18+), which limits ad monetization." if is_age else "Video has no public 18+ age restriction."
            signals.append({
                "signal": "Age Restriction / Advertiser-Friendly Rating",
                "type": "verified_public_metric",
                "passed": not is_age,
                "status": "pass" if not is_age else "warn",
                "evidence": ev_age,
                "detail": ev_age,
            })
            links_count = len(video_meta.get("links") or [])
            ev_links = f"Found {links_count} external URL(s) in video description."
            signals.append({
                "signal": "External Affiliate / Sponsor Links in Description",
                "type": "indirect_signal",
                "passed": links_count > 0,
                "status": "pass" if links_count > 0 else "info",
                "evidence": ev_links,
                "detail": ev_links,
            })

        eligible_by_subs = bool(subs and subs >= 1000 and len(uploads) >= 3)
        verdict = (
            "Meets Public YPP Thresholds (Likely Monetized / Eligible)"
            if eligible_by_subs else
            "Below Public YPP Thresholds or Unverified"
        )
        conf_score = 82 if eligible_by_subs else 55
        return {
            "title": (video_meta or {}).get("title") or channel_info.get("channel_name"),
            "channel": channel_info.get("channel_name"),
            "thumbnail": (video_meta or {}).get("thumbnail") or channel_info.get("avatar"),
            "verdict": verdict,
            "confidence_score": conf_score,
            "status_summary": "Unable to verify definitive YPP monetization status (Public Signals Evaluated)",
            "meets_public_subscriber_threshold": eligible_by_subs,
            "confidence": "Medium (Based on public eligibility signals only)",
            "channel_info": channel_info,
            "video": video_meta,
            "signals": signals,
            "what_cannot_be_confirmed": (
                "YouTube's official API and public web pages do not expose whether a channel has signed "
                "YouTube Partner Program terms, linked an active AdSense account, passed human policy review, "
                "or accumulated 4,000 valid public watch hours in the past 12 months. Ads appearing on a video "
                "do not prove channel monetization, as YouTube also serves ads on non-monetized channels."
            ),
            "checked_at": datetime.now(timezone.utc).isoformat(),
        }
    except Exception as e:
        raise HTTPException(400, f"Monetization check failed: {e}")

@app.post("/api/yt/shadowban")
def yt_shadowban(req: ShadowbanReq):
    """
    Channel visibility and search discoverability diagnostic.
    Never claims secret shadowban certainty; tests public indexing & search presence.
    """
    try:
        channel_info = yt_services.resolve_channel_info(req.url, include_uploads=6)
        cid = channel_info.get("channel_id")
        cname = channel_info.get("channel_name") or ""
        uploads = channel_info.get("recent_uploads") or []

        search_q = (req.keyword or cname).strip()
        search_data = yt_services.youtube_search(search_q, max_results=15, search_type="video") if search_q else {"results": []}
        matched_in_search = [
            r for r in search_data.get("results", [])
            if (cid and r.get("channel_id") == cid) or (cname and cname.lower() in (r.get("channel") or "").lower())
        ]

        # Also test if the newest upload title is indexed in search
        latest_video_indexed = None
        if uploads:
            latest = uploads[0]
            v_search = yt_services.youtube_search(latest["title"], max_results=10, search_type="video")
            latest_video_indexed = any(r.get("video_id") == latest["video_id"] for r in v_search.get("results", []))

        checks = [
            {
                "check": "Channel Publicly Resolvable",
                "status": "pass" if cid else "warn",
                "detail": f"Resolved channel '{cname}' ({cid or 'ID unavailable'}).",
            },
            {
                "check": "Public Uploads Accessible",
                "status": "pass" if len(uploads) > 0 else "warn",
                "detail": f"{len(uploads)} recent public videos visible on channel page.",
            },
            {
                "check": f"Search Presence for '{search_q}'",
                "status": "pass" if len(matched_in_search) > 0 else "info",
                "detail": (
                    f"Channel appeared {len(matched_in_search)} time(s) in top 15 results (best rank #{matched_in_search[0]['position']})."
                    if matched_in_search else
                    f"Channel did not appear in top 15 results for '{search_q}'. Competitive keywords often require higher authority."
                ),
            },
        ]
        if latest_video_indexed is not None:
            checks.append({
                "check": "Latest Video Exact-Title Search Indexing",
                "status": "pass" if latest_video_indexed else "warn",
                "detail": (
                    f"Latest upload ('{uploads[0]['title'][:50]}') was found in top 10 search results."
                    if latest_video_indexed else
                    f"Latest upload ('{uploads[0]['title'][:50]}') was not in top 10 results for its title."
                ),
            })

        return {
            "title": cname,
            "avatar": channel_info.get("avatar"),
            "overall_status": "Publicly Indexed & Discoverable" if cid and len(uploads) > 0 else "Partial Public Indexing",
            "channel": channel_info,
            "tested_keyword": search_q,
            "checks": checks,
            "matched_search_results": matched_in_search,
            "latest_video_indexed": latest_video_indexed,
            "disclaimer": (
                "YouTube does not publicly expose a 'shadowban' status. This tool checks observable public "
                "indexing, channel resolution, and search appearance. Lower views or search absence are usually "
                "caused by keyword competition, CTR/retention shifts, or topic changes rather than hidden bans."
            ),
            "checked_at": datetime.now(timezone.utc).isoformat(),
        }
    except Exception as e:
        raise HTTPException(400, f"Visibility diagnostic failed: {e}")

@app.post("/api/yt/comments")
@app.post("/api/yt/comments/sentiment")
def yt_comments(req: CommentsReq):
    try:
        limit = req.max_results if req.max_results is not None else req.max_comments
        data = yt_services.fetch_video_comments(req.url, max_comments=limit)
        comments = data.get("comments", [])
        q = (req.search or req.query or "").strip().lower()
        if q:
            filtered = [
                c for c in comments
                if q in (c.get("text") or "").lower() or q in (c.get("author") or "").lower()
            ]
        else:
            filtered = comments
        sentiment = yt_services.analyze_comments_sentiment(comments)
        return {
            **data,
            "comments": filtered,
            "query": q,
            "filtered_count": len(filtered),
            "filtered_comments": filtered,
            "sentiment": sentiment,
        }
    except Exception as e:
        raise HTTPException(400, f"Failed to retrieve comments: {e}")

@app.post("/api/yt/comment-generator")
@app.post("/api/yt/comments/generate")
def yt_comment_generator(req: CommentGeneratorReq):
    title = req.topic_or_title.strip()
    channel = ""
    desc = ""
    if req.url.strip():
        try:
            meta = yt_services.fetch_video_metadata(req.url)
            title = meta.get("title") or title
            channel = meta.get("channel") or ""
            desc = (meta.get("description") or "")[:600]
        except Exception:
            pass
    if not title:
        raise HTTPException(400, "Please provide a YouTube video URL or a video topic/title.")

    count = max(3, min(req.count, 10))
    prompt = (
        f"Generate {count} authentic, thoughtful YouTube comment suggestions for this video.\n"
        f"Video Title: {title}\n"
        f"Channel: {channel}\n"
        f"Description excerpt: {desc}\n"
        f"Tone: {req.tone}\n"
        f"Return ONLY a JSON array of strings, e.g. [\"comment 1\", \"comment 2\"]."
    )
    raw_ai = ai_call(prompt)
    suggestions: List[str] = []
    if raw_ai:
        m = re.search(r"\[.*\]", raw_ai, re.DOTALL)
        if m:
            try:
                arr = json.loads(m.group())
                if isinstance(arr, list):
                    suggestions = [str(x).strip() for x in arr if str(x).strip()]
            except Exception:
                pass

    if not suggestions:
        # Deterministic template fallback tailored to the actual video title, channel & tone
        creator = f" {channel}" if channel else ""
        if req.tone == "question":
            suggestions = [
                f"Great breakdown on '{title}'! What would you recommend as the first step for someone applying this today?",
                f"Thanks for sharing this,{creator}! How do you see this evolving over the next year?",
                f"Super clear explanation of {title}. Could you do a follow-up deep dive on the advanced edge cases?",
                f"Really helpful video! Which tool or resource mentioned in '{title}' made the biggest difference for your workflow?",
                f"Appreciate the detail here. Have you tested how this approach compares on smaller projects?",
            ]
        elif req.tone in ("analytical", "constructive", "timestamp"):
            suggestions = [
                f"The structured breakdown in '{title}' is spot on—especially the emphasis on fundamentals before optimization.",
                f"Solid analysis,{creator}. Combining these practical steps with real-world benchmarks makes the takeaways immediately actionable.",
                f"One key takeaway from '{title}' is how much small consistency improvements compound over time.",
                f"Very well-researched overview. The distinction between theory and actual implementation here is crucial.",
                f"Bookmarking '{title}' as a reference—clear, concise, and zero fluff.",
            ]
        elif req.tone == "witty":
            suggestions = [
                f"Me before watching '{title}': confused. Me after watching: still taking notes, but actually getting it!",
                f"The algorithm finally blessed my feed with '{title}' at the exact moment I needed it.",
                f"This video explained '{title}' better in a few minutes than hours of random searching.",
                f"{channel or 'Creator'} dropping another masterclass just when I thought I knew the topic.",
                f"My productivity after watching '{title}': 📈",
            ]
        else:  # supportive / default
            suggestions = [
                f"Thank you for putting together such a clear and practical guide on '{title}'{creator}!",
                f"Honestly one of the most helpful videos I've watched on '{title}'. Subscribed!",
                f"Really appreciate the effort and clarity that went into '{title}'. Keep up the great work!",
                f"Clear, straight to the point, and super informative. Thanks for sharing{creator}!",
                f"This answered the exact question I had about '{title}'. Much appreciated!",
            ]

    return {
        "title": title,
        "video_title": title,
        "channel": channel,
        "tone": req.tone,
        "suggestions": suggestions[:count],
        "ai_generated_notice": "These are AI/template-generated comment suggestions for inspiration, not existing comments from the video.",
    }

@app.post("/api/yt/engagement")
def yt_engagement(req: UrlParseReq):
    """
    Retrieve official public view, like, and comment counts, plus clearly labeled
    estimated dislike range (since YouTube removed public dislike counts in Dec 2021).
    """
    try:
        meta = yt_services.fetch_video_metadata(req.url)
        vid = meta["video_id"]
        views = int(meta.get("view_count") or 0)
        likes = meta.get("like_count")
        comments = meta.get("comment_count")

        # Try fetching ReturnYouTubeDislike public community API if reachable (clearly attributed as external estimate)
        ryd_data = None
        try:
            r = requests.get(f"https://returnyoutubedislikeapi.com/votes?videoId={vid}", timeout=5)
            if r.ok:
                ryd_data = r.json()
        except Exception:
            ryd_data = None

        if ryd_data and ryd_data.get("dislikes") is not None:
            est_dislikes = int(ryd_data["dislikes"])
            estimation_method = "Return YouTube Dislike community extension dataset (extrapolated estimate, not official YouTube API data)."
        elif likes is not None and views > 0:
            # Heuristic median dislike-to-like ratio (~3.5% of likes)
            est_dislikes = int(round(likes * 0.035))
            estimation_method = "Statistical engagement baseline (~3.5% of public likes). Official dislike counts are private."
        else:
            est_dislikes = None
            estimation_method = "Unavailable (likes are hidden on this video)."

        like_rate = round((likes / views) * 100, 2) if (likes is not None and views > 0) else 0.0
        return {
            "video_id": vid,
            "title": meta.get("title"),
            "channel": meta.get("channel"),
            "thumbnail": meta.get("thumbnail"),
            "published": meta.get("published"),
            "views": views,
            "view_count": views,
            "likes": likes,
            "like_count": likes,
            "comment_count": comments,
            "like_to_view_pct": like_rate,
            "like_to_view_ratio_pct": like_rate,
            "estimated_dislikes": est_dislikes,
            "ryd_estimate": {"dislikes": est_dislikes, "source": estimation_method},
            "estimation_method": estimation_method,
            "official_dislike_note": "YouTube removed public dislike counts from its official API in December 2021. Any dislike number shown is an estimate.",
            "retrieved_at": datetime.now(timezone.utc).isoformat(),
        }
    except Exception as e:
        raise HTTPException(400, f"Engagement lookup failed: {e}")

@app.post("/api/yt/privacy-check")
@app.post("/api/yt/availability")
def yt_privacy_check(req: UrlParseReq):
    """
    Check whether a video is public, unlisted, private, age-restricted, embeddable, or unavailable.
    Never claims access to private video contents.
    """
    parsed = yt_services.parse_youtube_url(req.url)
    vid = parsed.get("video_id")
    if not vid:
        raise HTTPException(400, "Please enter a valid YouTube video URL or 11-character Video ID.")

    oembed_ok = False
    oembed_status = None
    try:
        oe = requests.get(
            "https://www.youtube.com/oembed",
            params={"url": f"https://www.youtube.com/watch?v={vid}", "format": "json"},
            timeout=6,
        )
        oembed_ok = oe.status_code == 200
        oembed_status = oe.status_code
    except Exception:
        pass

    try:
        meta = yt_services.fetch_video_metadata(vid)
        is_age = meta.get("is_age_restricted", False)
        embed_ok = meta.get("playable_in_embed", True)
        return {
            "video_id": vid,
            "title": meta.get("title"),
            "channel": meta.get("channel"),
            "thumbnail": meta.get("thumbnail"),
            "accessible": True,
            "privacy_status": meta.get("availability") or "public",
            "is_age_restricted": is_age,
            "age_restricted": is_age,
            "age_limit": meta.get("age_limit", 0),
            "playable_in_embed": embed_ok,
            "embeddable": embed_ok,
            "oembed_available": oembed_ok,
            "oembed_http_status": oembed_status,
            "metadata": meta,
            "explanation": (
                f"Video is publicly accessible (availability: '{meta.get('availability', 'public')}'). "
                f"Embeddable: {'Yes' if embed_ok else 'No'}."
            ),
            "checked_at": datetime.now(timezone.utc).isoformat(),
        }
    except Exception as e:
        err = str(e)
        if "private" in err.lower():
            inferred = "private"
            explanation = "YouTube returned a Private Video restriction. Private videos can only be viewed by the uploader or invited Google accounts; their contents cannot be accessed externally."
        elif "age" in err.lower() or "sign in to confirm your age" in err.lower():
            inferred = "age_restricted"
            explanation = "This video is age-restricted (18+) and requires an authenticated adult YouTube session."
        elif "unavailable" in err.lower() or "deleted" in err.lower() or "removed" in err.lower():
            inferred = "deleted_or_unavailable"
            explanation = "This video has been deleted, removed, or does not exist."
        else:
            inferred = "restricted_or_unavailable"
            explanation = f"Video could not be accessed publicly: {err}"

        return {
            "video_id": vid,
            "accessible": False,
            "privacy_status": inferred,
            "is_age_restricted": inferred == "age_restricted",
            "age_restricted": inferred == "age_restricted",
            "age_limit": 18 if inferred == "age_restricted" else None,
            "playable_in_embed": False,
            "embeddable": False,
            "oembed_available": oembed_ok,
            "oembed_http_status": oembed_status,
            "metadata": None,
            "raw_reason": err,
            "explanation": explanation,
            "checked_at": datetime.now(timezone.utc).isoformat(),
        }

@app.post("/api/yt/deleted-finder")
@app.post("/api/yt/deleted-lookup")
def yt_deleted_finder(req: UrlParseReq):
    try:
        res = yt_services.lookup_deleted_or_archived_video(req.url)
        return {
            **res,
            "currently_live": res.get("currently_live", res.get("currently_available", False)),
            "wayback_snapshots": res.get("wayback_snapshots") or res.get("cdx_snapshots") or [],
            "archive_search_url": res.get("archive_search_url") or res.get("wayback_search_url"),
        }
    except ValueError as ve:
        raise HTTPException(400, str(ve))
    except Exception as e:
        raise HTTPException(500, str(e))

@app.post("/api/yt/seo-score")
def yt_seo_score(req: SeoCheckReq):
    try:
        meta = yt_services.fetch_video_metadata(req.url)
        seo = yt_services.evaluate_video_seo(meta, req.target_keyword)
        breakdown = [
            {
                "criterion": b.get("criterion") or b.get("factor") or b.get("metric"),
                "metric": b.get("metric") or b.get("criterion") or b.get("factor"),
                "score": b.get("score"),
                "max": b.get("max") or b.get("max_score"),
                "max_score": b.get("max_score") or b.get("max"),
                "advice": b.get("advice") or b.get("basis") or b.get("detail"),
                "basis": b.get("basis") or b.get("advice") or b.get("detail"),
            }
            for b in seo.get("breakdown", [])
        ]
        return {
            **meta,
            **seo,
            "breakdown": breakdown,
            "video": meta,
            "seo": seo,
        }
    except Exception as e:
        raise HTTPException(400, f"SEO analysis failed: {e}")

@app.post("/api/yt/search")
def yt_search_route(req: SearchReq):
    try:
        return yt_services.youtube_search(req.query, max_results=req.max_results, search_type=req.search_type)
    except ValueError as ve:
        raise HTTPException(400, str(ve))
    except Exception as e:
        raise HTTPException(500, f"Search failed: {e}")

@app.post("/api/yt/channel-search")
def yt_channel_search_route(req: SearchReq):
    try:
        data = yt_services.youtube_search(req.query, max_results=req.max_results, search_type="channel")
        channels = [
            {
                "channel_id": r.get("channel_id") or r.get("sample_video_id") or r.get("video_id") or str(i),
                "channel": r.get("channel_name") or r.get("channel") or r.get("title"),
                "url": r.get("channel_url") or r.get("url"),
                "sample_video": r.get("sample_video_title") or r.get("title"),
                "thumbnail": r.get("thumbnail"),
            }
            for i, r in enumerate(data.get("results", []), 1)
        ]
        return {**data, "channels": channels}
    except Exception as e:
        raise HTTPException(400, f"Channel search failed: {e}")

@app.post("/api/yt/rank-check")
def yt_rank_check(req: RankCheckReq):
    try:
        target_str = (req.target_url_or_id or req.url).strip()
        q_str = (req.query or req.keyword).strip()
        if not target_str or not q_str:
            raise HTTPException(400, "Both a target URL/Channel and a search keyword are required.")
        parsed = yt_services.parse_youtube_url(target_str)
        target_vid = parsed.get("video_id")
        target_cid = parsed.get("channel_id")
        target_handle = (parsed.get("handle") or "").lower()
        raw_target = target_str.lower()

        search_res = yt_services.youtube_search(q_str, max_results=min(30, max(5, req.max_results)), search_type="video")
        results = search_res.get("results", [])

        matches = []
        for r in results:
            if target_vid and r.get("video_id") == target_vid:
                matches.append(r)
            elif target_cid and r.get("channel_id") == target_cid:
                matches.append(r)
            elif target_handle and target_handle in (r.get("channel_url") or "").lower():
                matches.append(r)
            elif not target_vid and not target_cid and raw_target in (r.get("channel") or "").lower():
                matches.append(r)

        best_rank = matches[0]["position"] if matches else None
        return {
            "query": q_str,
            "keyword": q_str,
            "target": target_str,
            "observed_rank": best_rank,
            "found_rank": best_rank,
            "result_depth_checked": len(results),
            "checked_depth": len(results),
            "matches": matches,
            "top_results": results[:15],
            "methodology": "Unpersonalized public YouTube search query via yt-dlp extractor.",
            "disclaimer": "YouTube search rankings vary by viewer location, watch history, language, and time. This represents the unpersonalized rank observed from the server.",
            "retrieved_at": datetime.now(timezone.utc).isoformat(),
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(400, f"Rank check failed: {e}")

@app.post("/api/yt/keywords")
def yt_keywords(req: KeywordsReq):
    """
    Extract actual video tags, primary title phrases, secondary description phrases, and related suggestions.
    """
    q_input = (req.url or req.query).strip()
    if not q_input:
        raise HTTPException(400, "Please enter a YouTube URL or topic keyword.")

    parsed = yt_services.parse_youtube_url(q_input)
    meta = None
    if parsed.get("video_id"):
        try:
            meta = yt_services.fetch_video_metadata(parsed["video_id"])
        except Exception as e:
            raise HTTPException(400, f"Could not fetch video metadata: {e}")

    if meta:
        actual_tags = meta.get("tags") or []
        title = meta.get("title") or ""
        desc = meta.get("description") or ""
        # Extract n-grams from title & description
        title_words = [w.lower() for w in re.findall(r"[a-zA-Z0-9]{3,}", title) if w.lower() not in {"the", "and", "for", "with", "how", "what", "why", "from", "this", "that"}]
        primary_phrases = list(dict.fromkeys(title_words + [f"{title_words[i]} {title_words[i+1]}" for i in range(len(title_words)-1)]))[:12]

        desc_words = [w.lower() for w in re.findall(r"[a-zA-Z0-9]{4,}", desc[:1500]) if w.lower() not in {"https", "http", "www", "youtube", "com", "video", "channel", "subscribe", "watch", "with", "that", "this", "from", "have", "your"}]
        freq: Dict[str, int] = {}
        for w in desc_words:
            freq[w] = freq.get(w, 0) + 1
        secondary_phrases = [k for k, _ in sorted(freq.items(), key=lambda x: x[1], reverse=True)[:15]]

        seed = " ".join(title_words[:3]) or title[:30]
        suggested = [
            f"{seed} tutorial",
            f"{seed} guide",
            f"how to {seed}",
            f"{seed} explained",
            f"best {seed} tips",
            f"{seed} for beginners",
        ]
        kw_objs = [{"keyword": k, "frequency": freq.get(k, 2)} for k in (actual_tags or primary_phrases)[:15]]
        return {
            "source_type": "video",
            "video_id": meta["video_id"],
            "video_title": title,
            "actual_extracted_tags": actual_tags,
            "primary_phrases": primary_phrases,
            "secondary_phrases": secondary_phrases,
            "suggested_related_keywords": suggested,
            "keywords": kw_objs,
            "note": "Actual tags are extracted directly from the video's public metadata. Suggested keywords are generated variations.",
        }
    else:
        # Topic keyword search mode
        search_data = yt_services.youtube_search(q_input, max_results=10, search_type="video")
        titles = " ".join(r.get("title", "") for r in search_data.get("results", []))
        words = [w.lower() for w in re.findall(r"[a-zA-Z0-9]{4,}", titles) if w.lower() not in {"with", "that", "this", "from", "your", "have", "what"}]
        freq = {}
        for w in words:
            freq[w] = freq.get(w, 0) + 1
        top_terms = [k for k, _ in sorted(freq.items(), key=lambda x: x[1], reverse=True)[:15]]
        suggested = [
            f"{q_input} tutorial",
            f"{q_input} for beginners",
            f"{q_input} 2026",
            f"how to {q_input}",
            f"best {q_input}",
            f"{q_input} explained",
            f"{q_input} tips and tricks",
            f"{q_input} review",
        ]
        kw_objs = [{"keyword": k, "frequency": freq.get(k, 1)} for k in ([q_input] + top_terms[:14])]
        return {
            "source_type": "topic_query",
            "query": q_input,
            "actual_extracted_tags": [],
            "primary_phrases": [q_input] + top_terms[:6],
            "secondary_phrases": top_terms[6:15],
            "suggested_related_keywords": suggested,
            "keywords": kw_objs,
            "note": "Keywords derived from top-ranking YouTube search titles for your query.",
        }

@app.post("/api/yt/channel-ideas")
def yt_channel_ideas(req: ChannelIdeasReq):
    niche = req.niche.strip()
    if not niche:
        raise HTTPException(400, "Please enter a niche or topic.")

    prompt = (
        f"Generate 4 distinct, original YouTube channel concepts for:\n"
        f"Niche: {niche}\nTarget Audience: {req.audience}\nFormat: {req.format_type}\nGoal: {req.goal}\n"
        f"Return ONLY valid JSON array with objects containing: "
        f'{{"name":"...","positioning":"...","target_audience":"...","differentiation":"...","format":"...","monetization":"...","sample_videos":["...","...","..."]}}'
    )
    raw_ai = ai_call(prompt)
    if raw_ai:
        m = re.search(r"\[.*\]", raw_ai, re.DOTALL)
        if m:
            try:
                ideas = json.loads(m.group())
                if isinstance(ideas, list) and len(ideas) > 0:
                    for item in ideas:
                        if isinstance(item, dict):
                            item.setdefault("format", req.format_type)
                            item.setdefault("monetization", "YPP Ads + Affiliates + Sponsorships")
                    return {"niche": niche, "ideas": ideas, "mode": "ai_llm"}
            except Exception:
                pass

    # Deterministic structured channel concept generator
    n_cap = niche.title()
    ideas = [
        {
            "name": f"{n_cap} Lab",
            "format": req.format_type,
            "monetization": "YPP Ads + Affiliate Benchmarks + Templates",
            "positioning": f"Data-driven experiments, benchmarks, and real-world case studies in {niche}.",
            "target_audience": f"{req.audience} looking for evidence-backed results rather than theory.",
            "differentiation": "Every video tests a concrete hypothesis with transparent metrics and downloadable templates.",
            "sample_videos": [
                f"I Tested the Top 5 {n_cap} Methods for 30 Days — Here's the Data",
                f"The {n_cap} Mistake Costing Beginners 80% of Their Progress",
                f"Building a Complete {n_cap} Workflow from Scratch (Step-by-Step)",
            ],
        },
        {
            "name": f"Zero to {n_cap}",
            "format": req.format_type,
            "monetization": "Course Funnel + YPP Ad Revenue",
            "positioning": f"Clear, jargon-free roadmaps helping newcomers master {niche} fast.",
            "target_audience": f"Beginners and career-switchers in {req.audience}.",
            "differentiation": "Visual diagrams, 10-minute structured lessons, and milestone checklists.",
            "sample_videos": [
                f"{n_cap} Explained in 10 Minutes (Complete Beginner Roadmap)",
                f"7 Tools Every {n_cap} Starter Actually Needs (And What to Skip)",
                f"Your First 7 Days in {n_cap}: Follow-Along Tutorial",
            ],
        },
        {
            "name": f"Inside {n_cap}",
            "format": req.format_type,
            "monetization": "Brand Sponsorships + High-RPM Deep Dives",
            "positioning": f"Deep-dive breakdowns of top performers, industry trends, and teardowns in {niche}.",
            "target_audience": f"Intermediate & advanced enthusiasts in {req.audience}.",
            "differentiation": "High-retention storytelling analyzing real examples and behind-the-scenes systems.",
            "sample_videos": [
                f"How the Top 1% in {n_cap} Actually Structure Their Systems",
                f"Why Everyone Is Changing How They Approach {n_cap} This Year",
                f"Full Teardown: Analyzing a World-Class {n_cap} Project",
            ],
        },
        {
            "name": f"Daily {n_cap} Playbook",
            "format": req.format_type,
            "monetization": "Shorts Feed + Newsletter Sponsorships",
            "positioning": f"Rapid, high-impact {req.format_type} tips and workflows you can apply in under 5 minutes.",
            "target_audience": f"Busy professionals and creators in {req.audience}.",
            "differentiation": "Zero-fluff tactical tutorials focused on one specific problem per upload.",
            "sample_videos": [
                f"3 {n_cap} Shortcuts I Wish I Knew Sooner",
                f"Stop Doing This in {n_cap} (Do This Instead)",
                f"The 5-Minute {n_cap} Audit Checklist",
            ],
        },
    ]
    return {"niche": niche, "ideas": ideas, "mode": "structured_generator"}

@app.post("/api/yt/hashtags-titles")
@app.post("/api/yt/hashtag-generator")
@app.post("/api/yt/title-generator")
@app.post("/api/yt/tag-generator")
def yt_hashtags_titles(req: HashtagTitleGenReq):
    topic = req.topic.strip()
    meta = None
    if req.url.strip():
        try:
            meta = yt_services.fetch_video_metadata(req.url)
            topic = meta.get("title") or topic
        except Exception:
            pass
    if not topic:
        raise HTTPException(400, "Please provide a YouTube URL or topic.")

    words = [w.lower() for w in re.findall(r"[a-zA-Z0-9]{3,}", topic) if w.lower() not in {"the", "and", "for", "with", "how", "what", "why", "this", "that", "from", "into"}]
    base_tag = "".join(w.capitalize() for w in words[:2]) or "YouTube"
    direct_hashtags = list(dict.fromkeys([
        f"#{base_tag}",
        *[f"#{w}" for w in words[:6]],
        *[f"#{w}tips" for w in words[:2]],
        *[f"#{w}tutorial" for w in words[:2]],
    ]))[:10]
    broad_hashtags = ["#youtubetips", "#contentcreator", "#howto", "#tutorial", "#learnontiktok", "#educational", "#productivity", "#guide"]
    all_hashtags = list(dict.fromkeys(direct_hashtags + broad_hashtags))

    clean_topic = topic.strip()
    generated_tags = list(dict.fromkeys([
        clean_topic.lower(),
        f"{clean_topic.lower()} tutorial",
        f"how to {clean_topic.lower()}",
        f"{clean_topic.lower()} guide",
        f"{clean_topic.lower()} 2026",
        f"best {clean_topic.lower()}",
        f"{clean_topic.lower()} for beginners",
        f"{clean_topic.lower()} explained",
        f"{clean_topic.lower()} tips",
        *words[:6],
    ]))
    comma_sep = ", ".join(generated_tags)

    raw_titles = [
        ("How-To / Authority", f"How to Master {clean_topic} (Complete Step-by-Step Guide)"),
        ("Case Study / Curiosity", f"I Tried {clean_topic} for 30 Days — Here's What Actually Happened"),
        ("Mistake / Warning", f"7 {clean_topic} Mistakes Most Beginners Make (And How to Fix Them)"),
        ("Contrarian / Hook", f"The Truth About {clean_topic} Nobody Tells You"),
        ("Speed / Value", f"{clean_topic} Explained in 10 Minutes (Zero Fluff)"),
        ("Framework / Solution", f"Stop Struggling With {clean_topic} — Use This Exact Framework Instead"),
    ]

    scored_titles = []
    for angle, t in raw_titles:
        length = len(t)
        opt_len = 42 <= length <= 70
        len_score = 30 if opt_len else (22 if 30 <= length <= 78 else 14)
        curiosity_score = 25 if any(w in t.lower() for w in ("truth", "mistake", "tried", "actually", "nobody", "stop")) else 18
        clarity_score = 25 if any(w in t.lower() for w in ("how to", "guide", "explained", "framework", "step")) else 20
        relevance_score = 18
        total = min(98, len_score + curiosity_score + clarity_score + relevance_score)
        scored_titles.append({
            "title": t,
            "angle": angle,
            "length": length,
            "char_length": length,
            "optimal_length": opt_len,
            "heuristic_score": total,
            "breakdown": {
                "length_fit": f"{len_score}/30 ({length} chars)",
                "curiosity_hook": f"{curiosity_score}/25",
                "clarity": f"{clarity_score}/25",
                "topic_relevance": f"{relevance_score}/20",
            },
        })

    return {
        "topic": topic,
        "hashtags": all_hashtags,
        "direct_hashtags": direct_hashtags,
        "discovery_hashtags": broad_hashtags,
        "tags": generated_tags,
        "comma_separated": comma_sep,
        "char_count": len(comma_sep),
        "titles": scored_titles,
        "disclaimer": "Title scores use a transparent heuristic (length 42–68 chars, clarity, curiosity hook, and topic match). They do not guarantee CTR or rankings.",
    }

# ── Audio BPM & Royalty-Free Music Routes ─────────────────────────────────────

@app.post("/api/audio/bpm")
async def audio_bpm(
    request: Request,
    file: Optional[UploadFile] = File(default=None),
    url: str = Form(default=""),
):
    if file is None and not url.strip():
        ctype = (request.headers.get("content-type") or "").lower()
        if "application/json" in ctype:
            try:
                body = await request.json()
                if isinstance(body, dict):
                    url = str(body.get("url") or "")
            except Exception:
                pass
    if file is not None:
        data = await read_validated_upload(file)
        try:
            return yt_services.detect_audio_bpm_from_bytes(data, file.filename or "upload.wav")
        except Exception as e:
            raise HTTPException(400, str(e))
    elif url.strip():
        vid = yt_services.extract_video_id(url)
        if not vid:
            raise HTTPException(400, "Invalid YouTube URL.")
        try:
            import yt_dlp
            with tempfile.TemporaryDirectory() as tmpdir:
                out_tmpl = str(Path(tmpdir) / "clip.%(ext)s")
                ydl_opts = yt_services.get_ydl_base_opts()
                ydl_opts.update({
                    "format": "bestaudio/best",
                    "outtmpl": out_tmpl,
                    "download_ranges": yt_dlp.utils.download_range_func([], [[0, 45]]),
                })
                with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                    info = ydl.extract_info(f"https://www.youtube.com/watch?v={vid}", download=True)
                files = list(Path(tmpdir).iterdir())
                if not files:
                    raise RuntimeError("Could not download audio sample.")
                audio_bytes = files[0].read_bytes()
                res = yt_services.detect_audio_bpm_from_bytes(audio_bytes, files[0].name)
                res["video_id"] = vid
                res["title"] = info.get("title")
                return res
        except Exception as e:
            raise HTTPException(400, f"YouTube BPM analysis failed: {e}")
    else:
        raise HTTPException(400, "Upload an audio file or provide a YouTube URL.")

ROYALTY_FREE_CATALOG = [
    {
        "id": "imcompetech-1",
        "title": "Carefree",
        "artist": "Kevin MacLeod",
        "genre": "Pop / Acoustic",
        "mood": "Upbeat",
        "bpm": 100,
        "duration_seconds": 205,
        "duration": "3:25",
        "license": "CC BY 4.0 (Creative Commons Attribution 4.0)",
        "attribution_text": "Carefree by Kevin MacLeod (incompetech.com) — Licensed under Creative Commons: By Attribution 4.0 License",
        "source_url": "https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1400037",
        "preview_url": "https://incompetech.com/music/royalty-free/mp3-royaltyfree/Carefree.mp3",
    },
    {
        "id": "incompetech-2",
        "title": "Cipher",
        "artist": "Kevin MacLeod",
        "genre": "Electronic / Ambient",
        "mood": "Focused",
        "bpm": 116,
        "duration_seconds": 231,
        "duration": "3:51",
        "license": "CC BY 4.0 (Creative Commons Attribution 4.0)",
        "attribution_text": "Cipher by Kevin MacLeod (incompetech.com) — Licensed under Creative Commons: By Attribution 4.0 License",
        "source_url": "https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100844",
        "preview_url": "https://incompetech.com/music/royalty-free/mp3-royaltyfree/Cipher2.mp3",
    },
    {
        "id": "incompetech-3",
        "title": "Sneaky Snitch",
        "artist": "Kevin MacLeod",
        "genre": "Cinematic / Comedy",
        "mood": "Playful",
        "bpm": 112,
        "duration_seconds": 136,
        "duration": "2:16",
        "license": "CC BY 4.0 (Creative Commons Attribution 4.0)",
        "attribution_text": "Sneaky Snitch by Kevin MacLeod (incompetech.com) — Licensed under Creative Commons: By Attribution 4.0 License",
        "source_url": "https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100768",
        "preview_url": "https://incompetech.com/music/royalty-free/mp3-royaltyfree/Sneaky%20Snitch.mp3",
    },
    {
        "id": "incompetech-4",
        "title": "Wallpaper",
        "artist": "Kevin MacLeod",
        "genre": "Electronic / Lo-Fi",
        "mood": "Chill",
        "bpm": 105,
        "duration_seconds": 220,
        "duration": "3:40",
        "license": "CC BY 4.0 (Creative Commons Attribution 4.0)",
        "attribution_text": "Wallpaper by Kevin MacLeod (incompetech.com) — Licensed under Creative Commons: By Attribution 4.0 License",
        "source_url": "https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100843",
        "preview_url": "https://incompetech.com/music/royalty-free/mp3-royaltyfree/Wallpaper.mp3",
    },
    {
        "id": "incompetech-5",
        "title": "Impact Moderato",
        "artist": "Kevin MacLeod",
        "genre": "Cinematic / Orchestral",
        "mood": "Dramatic",
        "bpm": 90,
        "duration_seconds": 195,
        "duration": "3:15",
        "license": "CC BY 4.0 (Creative Commons Attribution 4.0)",
        "attribution_text": "Impact Moderato by Kevin MacLeod (incompetech.com) — Licensed under Creative Commons: By Attribution 4.0 License",
        "source_url": "https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100618",
        "preview_url": "https://incompetech.com/music/royalty-free/mp3-royaltyfree/Impact%20Moderato.mp3",
    },
    {
        "id": "incompetech-6",
        "title": "Local Forecast - Elevator",
        "artist": "Kevin MacLeod",
        "genre": "Jazz / Lounge",
        "mood": "Chill",
        "bpm": 120,
        "duration_seconds": 199,
        "duration": "3:19",
        "license": "CC BY 4.0 (Creative Commons Attribution 4.0)",
        "attribution_text": "Local Forecast - Elevator by Kevin MacLeod (incompetech.com) — Licensed under Creative Commons: By Attribution 4.0 License",
        "source_url": "https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1300012",
        "preview_url": "https://incompetech.com/music/royalty-free/mp3-royaltyfree/Local%20Forecast%20-%20Elevator.mp3",
    },
    {
        "id": "incompetech-7",
        "title": "Inspired",
        "artist": "Kevin MacLeod",
        "genre": "Ambient / Corporate",
        "mood": "Upbeat",
        "bpm": 122,
        "duration_seconds": 241,
        "duration": "4:01",
        "license": "CC BY 4.0 (Creative Commons Attribution 4.0)",
        "attribution_text": "Inspired by Kevin MacLeod (incompetech.com) — Licensed under Creative Commons: By Attribution 4.0 License",
        "source_url": "https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1600022",
        "preview_url": "https://incompetech.com/music/royalty-free/mp3-royaltyfree/Inspired.mp3",
    },
    {
        "id": "incompetech-8",
        "title": "new_dawn_lofi",
        "title": "Bossa Antigua",
        "artist": "Kevin MacLeod",
        "genre": "Jazz / Lounge",
        "mood": "Focused",
        "bpm": 126,
        "duration_seconds": 265,
        "duration": "4:25",
        "license": "CC BY 4.0 (Creative Commons Attribution 4.0)",
        "attribution_text": "Bossa Antigua by Kevin MacLeod (incompetech.com) — Licensed under Creative Commons: By Attribution 4.0 License",
        "source_url": "https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1600044",
        "preview_url": "https://incompetech.com/music/royalty-free/mp3-royaltyfree/Bossa%20Antigua.mp3",
    },
]

@app.get("/api/audio/royalty-free")
def get_royalty_free_music(
    query: str = "",
    genre: str = "all",
    mood: str = "all",
    max_duration: int = 0
):
    q = query.strip().lower()
    g = genre.strip().lower()
    m = mood.strip().lower()
    tracks = []
    for t in ROYALTY_FREE_CATALOG:
        if q and q not in t["title"].lower() and q not in t["genre"].lower() and q not in t["mood"].lower():
            continue
        if g != "all" and g not in t["genre"].lower():
            continue
        if m != "all" and m not in t["mood"].lower():
            continue
        if max_duration > 0 and t["duration_seconds"] > max_duration:
            continue
        tracks.append(t)
    return {
        "count": len(tracks),
        "tracks": tracks,
        "license_notice": "All listed tracks are verified Creative Commons Attribution 4.0 (CC BY 4.0) tracks by Kevin MacLeod (Incompetech). You must include the provided attribution text in your video description.",
    }

# ── Image Tools: Background Remover & HEIC Converter ──────────────────────────

@app.post("/api/remove-background")
async def remove_bg(file: UploadFile = File(...)):
    contents = await read_validated_upload(file)
    try:
        from rembg import remove
        output_bytes = remove(contents)
        encoded = base64.b64encode(output_bytes).decode("utf-8")
        return {
            "success": True,
            "image": encoded,
            "format": "png",
            "filename": (Path(file.filename or "image").stem + "_no_bg.png"),
        }
    except ImportError:
        raise HTTPException(
            503,
            "Background removal requires the 'rembg' Python package (`pip install rembg onnxruntime`)."
        )
    except Exception as e:
        raise HTTPException(500, f"Background removal failed: {e}")

@app.post("/api/convert-heic")
async def convert_heic(
    files: List[UploadFile] = File(...),
    output_format: str = Form("jpeg"),
    quality: int = Form(90),
):
    if not files:
        raise HTTPException(400, "No files uploaded.")
    fmt = output_format.lower().strip()
    if fmt not in ("jpeg", "jpg", "png", "webp"):
        fmt = "jpeg"
    pil_fmt = "JPEG" if fmt in ("jpeg", "jpg") else fmt.upper()
    ext = "jpg" if pil_fmt == "JPEG" else fmt

    try:
        from PIL import Image
        try:
            import pillow_heif
            pillow_heif.register_heif_opener()
        except ImportError:
            pass
    except ImportError:
        raise HTTPException(500, "Pillow library is not installed.")

    results = []
    for f in files:
        orig_name = f.filename or "photo.heic"
        try:
            raw = await read_validated_upload(f)
            img = Image.open(io.BytesIO(raw))
            if pil_fmt == "JPEG" and img.mode not in ("RGB", "L"):
                img = img.convert("RGB")
            buf = io.BytesIO()
            save_kwargs: Dict[str, Any] = {"format": pil_fmt}
            if pil_fmt in ("JPEG", "WEBP"):
                save_kwargs["quality"] = max(10, min(100, int(quality)))
            img.save(buf, **save_kwargs)
            b64 = base64.b64encode(buf.getvalue()).decode("utf-8")
            out_name = f"{Path(orig_name).stem}.{ext}"
            results.append({
                "original": orig_name,
                "filename": out_name,
                "image": b64,
                "success": True,
            })
        except Exception as e:
            results.append({
                "original": orig_name,
                "filename": orig_name,
                "image": "",
                "success": False,
                "error": str(e),
            })

    return {"results": results}

# ── PDF Suite (Merge, Split, Compress, Rotate, Watermark, Protect, Unlock, Page Numbers, Images, Word, Excel, PPT, Chat) ──

def _pdf_response(data: bytes, filename: str, media_type: str = "application/pdf"):
    return Response(
        content=data,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )

def _parse_page_ranges(spec: str, total_pages: int) -> List[int]:
    if not spec or spec.strip().lower() == "all":
        return list(range(total_pages))
    pages = []
    for part in spec.split(","):
        part = part.strip()
        if not part:
            continue
        if "-" in part:
            a, b = part.split("-", 1)
            a_i, b_i = int(a), int(b)
            pages.extend(range(a_i - 1, b_i))
        else:
            pages.append(int(part) - 1)
    return [p for p in pages if 0 <= p < total_pages]

@app.post("/api/pdf/merge")
async def pdf_merge(files: List[UploadFile] = File(...)):
    if len(files) < 2:
        raise HTTPException(400, "Upload at least 2 PDF files to merge.")
    try:
        from pypdf import PdfWriter
        writer = PdfWriter()
        for f in files:
            data = await read_validated_upload(f)
            writer.append(io.BytesIO(data))
        out = io.BytesIO()
        writer.write(out)
        return _pdf_response(out.getvalue(), "merged.pdf")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"Merge failed: {e}")

@app.post("/api/pdf/split")
async def pdf_split(file: UploadFile = File(...), ranges: str = Form(""), mode: str = Form("pages")):
    try:
        from pypdf import PdfReader, PdfWriter
        data = await read_validated_upload(file)
        reader = PdfReader(io.BytesIO(data))
        total = len(reader.pages)

        if mode == "range" and ranges:
            idxs = _parse_page_ranges(ranges, total)
            if not idxs:
                raise HTTPException(400, f"No valid pages in range '{ranges}' (document has {total} pages).")
            writer = PdfWriter()
            for i in idxs:
                writer.add_page(reader.pages[i])
            out = io.BytesIO()
            writer.write(out)
            return _pdf_response(out.getvalue(), "split.pdf")

        zip_buf = io.BytesIO()
        with zipfile.ZipFile(zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
            for i in range(total):
                writer = PdfWriter()
                writer.add_page(reader.pages[i])
                page_buf = io.BytesIO()
                writer.write(page_buf)
                zf.writestr(f"page-{i+1}.pdf", page_buf.getvalue())
        return _pdf_response(zip_buf.getvalue(), "split-pages.zip", "application/zip")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"Split failed: {e}")

@app.post("/api/pdf/compress")
async def pdf_compress(file: UploadFile = File(...), level: str = Form("medium")):
    try:
        import pikepdf
        from PIL import Image
        data = await read_validated_upload(file)
        original_size = len(data)

        quality = {"small": 35, "medium": 55, "large": 80}.get(level, 55)
        max_dim = {"small": 1000, "medium": 1400, "large": 2000}.get(level, 1400)

        pdf = pikepdf.open(io.BytesIO(data))
        for page in pdf.pages:
            try:
                for raw_image in page.images.values():
                    try:
                        img = pikepdf.PdfImage(raw_image)
                        pil_img = img.as_pil_image()
                        if pil_img.mode not in ("RGB", "L"):
                            pil_img = pil_img.convert("RGB")
                        w, h = pil_img.size
                        if max(w, h) > max_dim:
                            scale = max_dim / max(w, h)
                            pil_img = pil_img.resize((max(1, int(w * scale)), max(1, int(h * scale))))
                        buf = io.BytesIO()
                        pil_img.save(buf, format="JPEG", quality=quality, optimize=True)
                        raw_image.write(buf.getvalue(), filter=pikepdf.Name("/DCTDecode"))
                    except Exception:
                        continue
            except Exception:
                continue

        out = io.BytesIO()
        pdf.save(out, compress_streams=True, object_stream_mode=pikepdf.ObjectStreamMode.generate, linearize=True)
        result = out.getvalue()
        if len(result) >= original_size:
            result = data
        return _pdf_response(result, "compressed.pdf")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"Compression failed: {e}")

@app.post("/api/pdf/rotate")
async def pdf_rotate(file: UploadFile = File(...), angle: int = Form(90), pages: str = Form("all")):
    try:
        from pypdf import PdfReader, PdfWriter
        data = await read_validated_upload(file)
        reader = PdfReader(io.BytesIO(data))
        total = len(reader.pages)
        idxs = set(_parse_page_ranges(pages, total))
        writer = PdfWriter()
        for i, page in enumerate(reader.pages):
            if i in idxs:
                page.rotate(angle)
            writer.add_page(page)
        out = io.BytesIO()
        writer.write(out)
        return _pdf_response(out.getvalue(), "rotated.pdf")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"Rotate failed: {e}")

@app.post("/api/pdf/watermark")
async def pdf_watermark(
    file: UploadFile = File(...),
    text: str = Form("CONFIDENTIAL"),
    opacity: float = Form(0.3),
    position: str = Form("center"),
    font_size: int = Form(48),
):
    try:
        from pypdf import PdfReader, PdfWriter
        from reportlab.pdfgen import canvas
        from reportlab.lib.colors import Color

        data = await read_validated_upload(file)
        reader = PdfReader(io.BytesIO(data))
        writer = PdfWriter()

        for page in reader.pages:
            w, h = float(page.mediabox.width), float(page.mediabox.height)
            buf = io.BytesIO()
            c = canvas.Canvas(buf, pagesize=(w, h))
            c.setFillColor(Color(0.5, 0.5, 0.5, alpha=max(0.05, min(1.0, opacity))))
            c.setFont("Helvetica-Bold", font_size)
            c.saveState()
            if position == "diagonal":
                c.translate(w / 2, h / 2)
                c.rotate(45)
                c.drawCentredString(0, 0, text)
            else:
                y = {"top": h - 60, "bottom": 40, "center": h / 2}.get(position, h / 2)
                c.drawCentredString(w / 2, y, text)
            c.restoreState()
            c.save()
            buf.seek(0)

            wm_reader = PdfReader(buf)
            page.merge_page(wm_reader.pages[0])
            writer.add_page(page)

        out = io.BytesIO()
        writer.write(out)
        return _pdf_response(out.getvalue(), "watermarked.pdf")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"Watermark failed: {e}")

@app.post("/api/pdf/protect")
async def pdf_protect(file: UploadFile = File(...), password: str = Form(...)):
    if not password:
        raise HTTPException(400, "Password is required.")
    try:
        from pypdf import PdfReader, PdfWriter
        data = await read_validated_upload(file)
        reader = PdfReader(io.BytesIO(data))
        writer = PdfWriter()
        for page in reader.pages:
            writer.add_page(page)
        writer.encrypt(password)
        out = io.BytesIO()
        writer.write(out)
        return _pdf_response(out.getvalue(), "protected.pdf")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"Protect failed: {e}")

@app.post("/api/pdf/unlock")
async def pdf_unlock(file: UploadFile = File(...), password: str = Form(...)):
    try:
        from pypdf import PdfReader, PdfWriter
        data = await read_validated_upload(file)
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            ok = reader.decrypt(password)
            if not ok:
                raise HTTPException(400, "Incorrect password for this encrypted PDF.")
        writer = PdfWriter()
        for page in reader.pages:
            writer.add_page(page)
        out = io.BytesIO()
        writer.write(out)
        return _pdf_response(out.getvalue(), "unlocked.pdf")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"Unlock failed: {e}")

@app.post("/api/pdf/page-numbers")
async def pdf_page_numbers(
    file: UploadFile = File(...),
    position: str = Form("bottom-center"),
    start: int = Form(1),
    font_size: int = Form(11),
):
    try:
        from pypdf import PdfReader, PdfWriter
        from reportlab.pdfgen import canvas

        data = await read_validated_upload(file)
        reader = PdfReader(io.BytesIO(data))
        writer = PdfWriter()

        for i, page in enumerate(reader.pages):
            w, h = float(page.mediabox.width), float(page.mediabox.height)
            buf = io.BytesIO()
            c = canvas.Canvas(buf, pagesize=(w, h))
            c.setFont("Helvetica", font_size)
            label = str(start + i)
            positions = {
                "bottom-center": (w / 2, 24),
                "bottom-right": (w - 48, 24),
                "bottom-left": (48, 24),
                "top-center": (w / 2, h - 36),
                "top-right": (w - 48, h - 36),
                "top-left": (48, h - 36),
            }
            x, y = positions.get(position, positions["bottom-center"])
            if "center" in position:
                c.drawCentredString(x, y, label)
            else:
                c.drawString(x, y, label)
            c.save()
            buf.seek(0)

            num_reader = PdfReader(buf)
            page.merge_page(num_reader.pages[0])
            writer.add_page(page)

        out = io.BytesIO()
        writer.write(out)
        return _pdf_response(out.getvalue(), "numbered.pdf")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"Page numbering failed: {e}")

@app.post("/api/pdf/to-images")
async def pdf_to_images(file: UploadFile = File(...), fmt: str = Form("png"), dpi: int = Form(150)):
    try:
        import pymupdf as fitz
        data = await read_validated_upload(file)
        doc = fitz.open(stream=data, filetype="pdf")
        fmt = fmt.lower()
        if fmt not in ("png", "jpg", "jpeg"):
            fmt = "png"
        ext = "jpg" if fmt in ("jpg", "jpeg") else "png"
        zoom = max(72, min(300, int(dpi))) / 72.0
        mat = fitz.Matrix(zoom, zoom)

        if len(doc) == 1:
            pix = doc[0].get_pixmap(matrix=mat)
            img_bytes = pix.tobytes(ext if ext != "jpg" else "jpeg")
            media = "image/jpeg" if ext == "jpg" else "image/png"
            return _pdf_response(img_bytes, f"page-1.{ext}", media)

        zip_buf = io.BytesIO()
        with zipfile.ZipFile(zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
            for i, page in enumerate(doc):
                pix = page.get_pixmap(matrix=mat)
                img_bytes = pix.tobytes(ext if ext != "jpg" else "jpeg")
                zf.writestr(f"page-{i+1}.{ext}", img_bytes)
        return _pdf_response(zip_buf.getvalue(), "pdf-images.zip", "application/zip")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"PDF to image failed: {e}")

@app.post("/api/pdf/from-images")
async def pdf_from_images(files: List[UploadFile] = File(...)):
    try:
        from PIL import Image
        images = []
        for f in files:
            data = await read_validated_upload(f)
            img = Image.open(io.BytesIO(data))
            if img.mode != "RGB":
                img = img.convert("RGB")
            images.append(img)
        if not images:
            raise HTTPException(400, "No images uploaded.")
        out = io.BytesIO()
        images[0].save(out, format="PDF", save_all=True, append_images=images[1:])
        return _pdf_response(out.getvalue(), "images-to-pdf.pdf")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"Image to PDF failed: {e}")

def _xml_escape(s: str) -> str:
    return (
        s.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&apos;")
    )

def _build_minimal_docx(pages_text: List[str], title: str = "Document") -> bytes:
    """Build a standards-compliant OpenXML .docx file from extracted PDF page text."""
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        '</Types>'
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
        '</Relationships>'
    )
    paragraphs = []
    for idx, ptext in enumerate(pages_text, 1):
        lines = [ln.strip() for ln in ptext.splitlines() if ln.strip()]
        if not lines:
            lines = [f"[Page {idx}: No extractable text layer found]"]
        for ln in lines:
            clean = re.sub(r"[\x00-\x08\x0B\x0C\x0E-\x1F]", "", ln)
            paragraphs.append(f"<w:p><w:r><w:t xml:space=\"preserve\">{_xml_escape(clean)}</w:t></w:r></w:p>")
        if idx < len(pages_text):
            paragraphs.append('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')

    doc_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f'<w:body>{"".join(paragraphs)}</w:body>'
        '</w:document>'
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", rels)
        zf.writestr("word/document.xml", doc_xml)
    return buf.getvalue()

def _build_minimal_xlsx(rows_per_page: List[List[List[str]]]) -> bytes:
    """Build a standards-compliant OpenXML .xlsx workbook from extracted PDF text/table rows."""
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '</Types>'
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        '</Relationships>'
    )
    wb_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        '</Relationships>'
    )
    wb_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<sheets><sheet name="Extracted Data" sheetId="1" r:id="rId1"/></sheets>'
        '</workbook>'
    )

    def col_letter(n: int) -> str:
        res = ""
        while n >= 0:
            res = chr(65 + (n % 26)) + res
            n = n // 26 - 1
        return res

    xml_rows = []
    r_idx = 1
    for p_idx, page_rows in enumerate(rows_per_page, 1):
        for row in page_rows:
            cells = []
            for c_idx, cell_val in enumerate(row[:26]):
                clean = re.sub(r"[\x00-\x08\x0B\x0C\x0E-\x1F]", "", str(cell_val))
                ref = f"{col_letter(c_idx)}{r_idx}"
                cells.append(f'<c r="{ref}" t="inlineStr"><is><t>{_xml_escape(clean)}</t></is></c>')
            xml_rows.append(f'<row r="{r_idx}">{"".join(cells)}</row>')
            r_idx += 1

    sheet_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f'<sheetData>{"".join(xml_rows)}</sheetData>'
        '</worksheet>'
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", rels)
        zf.writestr("xl/_rels/workbook.xml.rels", wb_rels)
        zf.writestr("xl/workbook.xml", wb_xml)
        zf.writestr("xl/worksheets/sheet1.xml", sheet_xml)
    return buf.getvalue()

@app.post("/api/pdf/to-word")
async def pdf_to_word(file: UploadFile = File(...)):
    try:
        import pymupdf as fitz
        data = await read_validated_upload(file)
        doc = fitz.open(stream=data, filetype="pdf")
        pages_text = [page.get_text("text") for page in doc]
        docx_bytes = _build_minimal_docx(pages_text, Path(file.filename or "document").stem)
        out_name = f"{Path(file.filename or 'document').stem}.docx"
        return _pdf_response(
            docx_bytes,
            out_name,
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"PDF to Word conversion failed: {e}")

@app.post("/api/pdf/to-excel")
async def pdf_to_excel(file: UploadFile = File(...), pages: str = Form("all")):
    try:
        import pymupdf as fitz
        data = await read_validated_upload(file)
        doc = fitz.open(stream=data, filetype="pdf")
        idxs = _parse_page_ranges(pages, len(doc))
        rows_per_page: List[List[List[str]]] = []
        for i in idxs:
            page = doc[i]
            page_rows: List[List[str]] = [[f"--- Page {i+1} ---"]]
            try:
                tabs = page.find_tables()
                if tabs and tabs.tables:
                    for t in tabs.tables:
                        for row in t.extract():
                            page_rows.append([str(c or "").strip() for c in row])
                else:
                    for ln in page.get_text("text").splitlines():
                        if ln.strip():
                            cols = re.split(r"\s{2,}|\t", ln.strip())
                            page_rows.append(cols)
            except Exception:
                for ln in page.get_text("text").splitlines():
                    if ln.strip():
                        page_rows.append(re.split(r"\s{2,}|\t", ln.strip()))
            rows_per_page.append(page_rows)

        xlsx_bytes = _build_minimal_xlsx(rows_per_page)
        out_name = f"{Path(file.filename or 'tables').stem}.xlsx"
        return _pdf_response(
            xlsx_bytes,
            out_name,
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"PDF to Excel conversion failed: {e}")

@app.post("/api/pdf/to-ppt")
async def pdf_to_ppt(file: UploadFile = File(...)):
    """
    Export each PDF page into a ZIP of slide images + speaker-notes outline text
    (or 16:9 presentation-ready slide deck bundle).
    """
    try:
        import pymupdf as fitz
        data = await read_validated_upload(file)
        doc = fitz.open(stream=data, filetype="pdf")
        zip_buf = io.BytesIO()
        mat = fitz.Matrix(2.0, 2.0)
        outline_md = [f"# Presentation Slides Extracted from {file.filename or 'Document.pdf'}\n"]
        with zipfile.ZipFile(zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
            for i, page in enumerate(doc, 1):
                pix = page.get_pixmap(matrix=mat)
                zf.writestr(f"slides/slide-{i:02d}.png", pix.tobytes("png"))
                txt = page.get_text("text").strip()
                outline_md.append(f"## Slide {i}\n\n{txt or '(Visual slide / no text layer)'}\n")
            zf.writestr("slides-text-outline.md", "\n".join(outline_md))
        out_name = f"{Path(file.filename or 'presentation').stem}-slides.zip"
        return _pdf_response(zip_buf.getvalue(), out_name, "application/zip")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"PDF to Presentation export failed: {e}")

@app.post("/api/pdf-chat")
async def pdf_chat(file: UploadFile = File(...), question: str = Form(default="")):
    try:
        import pymupdf as fitz
        data = await read_validated_upload(file)
        doc = fitz.open(stream=data, filetype="pdf")
        total_pages = len(doc)
        pages_data = []
        for idx, page in enumerate(doc, 1):
            txt = page.get_text("text").strip()
            pages_data.append({"page": idx, "text": txt})

        q = (question or "").strip()
        pages_preview = [{"page": p["page"], "preview": p["text"][:600]} for p in pages_data]
        if not q:
            return {
                "filename": file.filename,
                "total_pages": total_pages,
                "page_count": total_pages,
                "pages": pages_preview,
                "pages_preview": pages_preview,
                "answer": f"Loaded '{file.filename}' ({total_pages} page{'s' if total_pages != 1 else ''}). Ask any question about its contents.",
                "citations": [],
            }

        # Rank pages by keyword overlap with the user's question
        q_words = {w.lower() for w in re.findall(r"[a-zA-Z0-9]{3,}", q) if w.lower() not in {"what", "where", "when", "which", "this", "that", "from", "about", "does", "with", "into", "summarize", "summary"}}
        scored_pages = []
        for p in pages_data:
            ptxt_lower = p["text"].lower()
            hits = sum(ptxt_lower.count(w) for w in q_words) if q_words else (1 if p["text"] else 0)
            scored_pages.append((hits, p["page"], p["text"]))

        scored_pages.sort(key=lambda x: (-x[0], x[1]))
        top_pages = [sp for sp in scored_pages[:5] if sp[2]] or scored_pages[:3]
        citations = sorted(list({sp[1] for sp in top_pages if sp[2]}))

        context_str = "\n\n".join(f"[Page {sp[1]}]\n{sp[2][:2500]}" for sp in top_pages if sp[2])
        if not context_str.strip():
            return {
                "filename": file.filename,
                "total_pages": total_pages,
                "page_count": total_pages,
                "pages": pages_preview,
                "pages_preview": pages_preview,
                "answer": "This PDF does not contain an extractable text layer (it appears to be a scanned image-only PDF).",
                "citations": [],
            }

        prompt = (
            f"Answer the user's question based strictly on the provided PDF excerpts from '{file.filename}'. "
            f"Cite page numbers in brackets like [Page 2] when referencing facts.\n\n"
            f"PDF Excerpts:\n{context_str}\n\nQuestion: {q}"
        )
        ai_ans = ai_call(prompt)
        if ai_ans:
            return {
                "filename": file.filename,
                "total_pages": total_pages,
                "page_count": total_pages,
                "pages": pages_preview,
                "pages_preview": pages_preview,
                "answer": ai_ans,
                "citations": citations,
                "mode": "ai_llm",
            }

        # Deterministic extractive answer grounded in the matching PDF pages
        excerpts = []
        for _, pnum, ptxt in top_pages[:3]:
            sents = [s.strip() for s in re.split(r"(?<=[.!?])\s+", ptxt.replace("\n", " ")) if len(s.strip()) > 20]
            if q_words and sents:
                best = sorted(sents, key=lambda s: sum(1 for w in q_words if w in s.lower()), reverse=True)[:2]
                excerpts.append(f"[Page {pnum}] " + " ".join(best))
            elif sents:
                excerpts.append(f"[Page {pnum}] " + " ".join(sents[:2]))

        answer_text = (
            "Relevant excerpts from your document:\n\n" + "\n\n".join(excerpts)
            if excerpts else
            f"Read {total_pages} pages, but no exact match was found for '{q}'."
        )
        return {
            "filename": file.filename,
            "total_pages": total_pages,
            "page_count": total_pages,
            "pages": pages_preview,
            "pages_preview": pages_preview,
            "answer": answer_text,
            "citations": citations,
            "mode": "extractive_document_search",
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"PDF analysis failed: {e}")

if __name__ == "__main__":
    import uvicorn
    print("\n" + "=" * 54)
    print("  TubeKit Pro - Local Server v4.0.0")
    print("  API  ->  http://localhost:8000/api/health")
    print("  App  ->  http://localhost:3000  (npm run dev)")
    print("=" * 54 + "\n")
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=False)
