"""
TubeKit Pro — Shared YouTube Integration Layer
Provides URL parsing, official YouTube Data API v3 integration with yt-dlp public metadata fallback,
comment fetching/filtering/sentiment analysis, search/ranking, archive lookup, SEO scoring, and BPM detection.
"""
import os
import re
import time
import json
import math
import struct
import wave
import tempfile
import subprocess
from pathlib import Path
from typing import Optional, Dict, Any, List, Tuple
from urllib.parse import urlparse, parse_qs, quote_plus
from datetime import datetime, timezone
import requests

# ── Simple TTL Cache ──────────────────────────────────────────────────────────
_CACHE: Dict[str, Tuple[float, Any]] = {}
CACHE_TTL_SECONDS = 300  # 5 minutes

def cache_get(key: str) -> Optional[Any]:
    entry = _CACHE.get(key)
    if not entry:
        return None
    ts, val = entry
    if time.time() - ts > CACHE_TTL_SECONDS:
        _CACHE.pop(key, None)
        return None
    return val

def cache_set(key: str, val: Any) -> Any:
    if len(_CACHE) > 500:
        # Evict oldest 100 entries
        oldest = sorted(_CACHE.keys(), key=lambda k: _CACHE[k][0])[:100]
        for k in oldest:
            _CACHE.pop(k, None)
    _CACHE[key] = (time.time(), val)
    return val

# ── URL Parsing & Normalization ───────────────────────────────────────────────

def parse_time_offset(val: str) -> Optional[int]:
    """Parse YouTube t= parameter (e.g. '90', '1m30s', '1h2m3s', '01:30') into seconds."""
    if not val:
        return None
    val = val.strip()
    if val.isdigit():
        return int(val)
    if ":" in val:
        parts = [p for p in val.split(":") if p.isdigit()]
        if len(parts) == 2:
            return int(parts[0]) * 60 + int(parts[1])
        if len(parts) == 3:
            return int(parts[0]) * 3600 + int(parts[1]) * 60 + int(parts[2])
    m = re.match(r"^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$", val, re.IGNORECASE)
    if m and any(m.groups()):
        h = int(m.group(1) or 0)
        mins = int(m.group(2) or 0)
        s = int(m.group(3) or 0)
        return h * 3600 + mins * 60 + s
    return None

def parse_youtube_url(raw_input: str) -> Dict[str, Any]:
    """
    Comprehensive YouTube URL / identifier parser.
    Supports watch, youtu.be, shorts, embed, live, playlist, @handle, /channel/UC..., /c/..., /user/...,
    raw 11-char video ID, or raw 24-char UC... channel ID.
    """
    s = (raw_input or "").strip()
    result: Dict[str, Any] = {
        "original_input": s,
        "is_valid": False,
        "entity_type": "unknown",  # video | shorts | live | playlist | channel | handle | legacy_user | custom_url
        "video_id": None,
        "channel_id": None,
        "handle": None,
        "legacy_username": None,
        "custom_name": None,
        "playlist_id": None,
        "start_time_seconds": None,
        "canonical_video_url": None,
        "canonical_channel_url": None,
        "canonical_playlist_url": None,
        "embed_url": None,
        "errors": [],
    }
    if not s:
        result["errors"].append("Input is empty.")
        return result

    # Direct Channel ID (UC + 22 chars = 24 chars)
    if re.match(r"^UC[0-9A-Za-z_-]{22}$", s):
        result.update({
            "is_valid": True,
            "entity_type": "channel",
            "channel_id": s,
            "canonical_channel_url": f"https://www.youtube.com/channel/{s}",
        })
        return result

    # Direct Handle (@name)
    if s.startswith("@") and re.match(r"^@[0-9A-Za-z_.-]{2,50}$", s):
        result.update({
            "is_valid": True,
            "entity_type": "handle",
            "handle": s,
            "canonical_channel_url": f"https://www.youtube.com/{s}",
        })
        return result

    # Direct Video ID (11 chars)
    if re.match(r"^[0-9A-Za-z_-]{11}$", s):
        result.update({
            "is_valid": True,
            "entity_type": "video",
            "video_id": s,
            "canonical_video_url": f"https://www.youtube.com/watch?v={s}",
            "embed_url": f"https://www.youtube.com/embed/{s}",
        })
        return result

    # Direct Playlist ID (PL, UU, LL, OLAK5uy_...)
    if re.match(r"^(PL|UU|LL|FL|OLAK5uy_)[0-9A-Za-z_-]{10,}$", s):
        result.update({
            "is_valid": True,
            "entity_type": "playlist",
            "playlist_id": s,
            "canonical_playlist_url": f"https://www.youtube.com/playlist?list={s}",
        })
        return result

    # Add scheme if missing for URL parsing
    url_str = s if re.match(r"^https?://", s, re.IGNORECASE) else f"https://{s}"
    try:
        parsed = urlparse(url_str)
    except Exception:
        result["errors"].append("Malformed URL.")
        return result

    if parsed.username or parsed.password:
        result["errors"].append("URLs containing embedded credentials are not permitted.")
        return result

    raw_host = (parsed.hostname or "").lower()
    host = re.sub(r"^(www\.|m\.|music\.)", "", raw_host)
    path = parsed.path or ""
    qs = parse_qs(parsed.query or "")

    if host not in ("youtube.com", "youtu.be", "youtube-nocookie.com"):
        result["errors"].append(f"Unsupported domain '{raw_host or parsed.netloc}'. Please provide a valid YouTube URL.")
        return result

    # Extract time offset
    t_raw = (qs.get("t") or qs.get("start") or [None])[0]
    if t_raw:
        result["start_time_seconds"] = parse_time_offset(t_raw)

    # Extract playlist ID
    list_id = (qs.get("list") or [None])[0]
    if list_id:
        result["playlist_id"] = list_id
        result["canonical_playlist_url"] = f"https://www.youtube.com/playlist?list={list_id}"

    # 1. youtu.be/<id>
    if host == "youtu.be":
        seg = path.strip("/").split("/")[0]
        if re.match(r"^[0-9A-Za-z_-]{11}$", seg):
            result["video_id"] = seg
            result["entity_type"] = "video"
            result["is_valid"] = True
        else:
            result["errors"].append("Invalid video ID in youtu.be short link.")
    else:
        # 2. youtube.com paths
        parts = [p for p in path.split("/") if p]
        if not parts:
            result["errors"].append("URL points to YouTube homepage without a video or channel path.")
        elif parts[0] == "watch":
            vid = (qs.get("v") or [None])[0]
            if vid and re.match(r"^[0-9A-Za-z_-]{11}$", vid):
                result["video_id"] = vid
                result["entity_type"] = "video"
                result["is_valid"] = True
            elif list_id:
                result["entity_type"] = "playlist"
                result["is_valid"] = True
            else:
                result["errors"].append("Missing or invalid 'v' parameter in watch URL.")
        elif parts[0] in ("shorts", "embed", "live", "v") and len(parts) >= 2:
            vid = parts[1]
            if re.match(r"^[0-9A-Za-z_-]{11}$", vid):
                result["video_id"] = vid
                result["entity_type"] = "shorts" if parts[0] == "shorts" else ("live" if parts[0] == "live" else "video")
                result["is_valid"] = True
            else:
                result["errors"].append(f"Invalid video ID in /{parts[0]}/ URL.")
        elif parts[0] == "playlist":
            if list_id:
                result["entity_type"] = "playlist"
                result["is_valid"] = True
            else:
                result["errors"].append("Missing 'list' parameter in playlist URL.")
        elif parts[0].startswith("@"):
            handle = parts[0]
            result["handle"] = handle
            result["entity_type"] = "handle"
            result["canonical_channel_url"] = f"https://www.youtube.com/{handle}"
            result["is_valid"] = True
        elif parts[0] == "channel" and len(parts) >= 2:
            cid = parts[1]
            if re.match(r"^UC[0-9A-Za-z_-]{22}$", cid):
                result["channel_id"] = cid
                result["entity_type"] = "channel"
                result["canonical_channel_url"] = f"https://www.youtube.com/channel/{cid}"
                result["is_valid"] = True
            else:
                result["errors"].append("Invalid YouTube Channel ID format (expected 24-character ID starting with 'UC').")
        elif parts[0] == "user" and len(parts) >= 2:
            uname = parts[1]
            result["legacy_username"] = uname
            result["entity_type"] = "legacy_user"
            result["canonical_channel_url"] = f"https://www.youtube.com/user/{uname}"
            result["is_valid"] = True
        elif parts[0] == "c" and len(parts) >= 2:
            cname = parts[1]
            result["custom_name"] = cname
            result["entity_type"] = "custom_url"
            result["canonical_channel_url"] = f"https://www.youtube.com/c/{cname}"
            result["is_valid"] = True
        else:
            result["errors"].append(f"Unrecognized YouTube URL path '/{'/'.join(parts)}'.")

    if result["video_id"]:
        vid = result["video_id"]
        t_sec = result["start_time_seconds"]
        result["canonical_video_url"] = f"https://www.youtube.com/watch?v={vid}" + (f"&t={t_sec}s" if t_sec else "")
        result["embed_url"] = f"https://www.youtube.com/embed/{vid}" + (f"?start={t_sec}" if t_sec else "")

    return result

def extract_video_id(url: str) -> Optional[str]:
    parsed = parse_youtube_url(url)
    return parsed.get("video_id")

def fmt_dur(secs: Any) -> str:
    if secs is None or secs == "":
        return "0:00"
    try:
        s = int(float(secs))
        if s <= 0:
            return "0:00"
        h, r = divmod(s, 3600)
        m, sec = divmod(r, 60)
        return f"{h}:{m:02d}:{sec:02d}" if h else f"{m}:{sec:02d}"
    except Exception:
        return "Unknown"

def get_ydl_base_opts() -> Dict[str, Any]:
    opts: Dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "socket_timeout": 25,
        "http_headers": {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/125.0.0.0 Safari/537.36"
            ),
            "Accept-Language": "en-US,en;q=0.9",
        },
        "extractor_args": {
            "youtube": {
                "player_client": ["web", "android", "ios"],
            }
        },
    }
    cookies_file = os.environ.get("YTDLP_COOKIES_FILE")
    if cookies_file and Path(cookies_file).exists():
        opts["cookiefile"] = cookies_file
    return opts

# ── Video Metadata & Inspection ───────────────────────────────────────────────

def _fetch_watch_html_or_oembed_fallback(vid: str) -> Tuple[Dict[str, Any], str]:
    """
    Public watch-page HTML (ytInitialPlayerResponse) and YouTube oEmbed fallback
    for environments (such as serverless datacenter IPs) where yt-dlp hits bot checks
    and YOUTUBE_API_KEY is not configured. Returns ({}, '') for unavailable/deleted videos.
    """
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
        ),
        "Accept-Language": "en-US,en;q=0.9",
        "Cookie": "CONSENT=YES+cb; SOCS=CAI",
    }

    try:
        r = requests.get(f"https://www.youtube.com/watch?v={vid}&hl=en", headers=headers, timeout=10)
        if r.ok and r.text:
            m = re.search(r"ytInitialPlayerResponse\s*=\s*", r.text)
            if m:
                try:
                    player_resp, _ = json.JSONDecoder().raw_decode(r.text, m.end())
                    play_status = (player_resp.get("playabilityStatus") or {}).get("status", "")
                    vd = player_resp.get("videoDetails") or {}
                    mf = (player_resp.get("microformat") or {}).get("playerMicroformatRenderer") or {}
                    if play_status == "ERROR" and not vd:
                        return {}, ""
                    if vd and vd.get("videoId") == vid:
                        pub_date = (mf.get("publishDate") or mf.get("uploadDate") or "").replace("-", "")
                        return {
                            "id": vid,
                            "title": vd.get("title"),
                            "uploader": vd.get("author"),
                            "channel": vd.get("author"),
                            "channel_id": vd.get("channelId"),
                            "duration": int(vd.get("lengthSeconds") or 0),
                            "view_count": int(vd.get("viewCount") or 0),
                            "description": vd.get("shortDescription") or "",
                            "tags": vd.get("keywords") or [],
                            "upload_date": pub_date[:8] if len(pub_date) >= 8 else "",
                            "categories": [mf["category"]] if mf.get("category") else [],
                            "playable_in_embed": bool(mf.get("embed", {}).get("iframeUrl", True)),
                            "is_live": bool(vd.get("isLiveContent") and mf.get("liveBroadcastDetails", {}).get("isLiveNow")),
                            "was_live": bool(vd.get("isLiveContent")),
                            "availability": "public" if mf.get("isFamilySafe", True) else "age_restricted_or_limited",
                            "age_limit": 0 if mf.get("isFamilySafe", True) else 18,
                        }, "youtube_watch_html"
                except Exception:
                    pass
    except Exception:
        pass

    # Official unauthenticated oEmbed fallback (returns 400/401/404 for deleted/private videos)
    try:
        oe = requests.get(
            "https://www.youtube.com/oembed",
            params={"url": f"https://www.youtube.com/watch?v={vid}", "format": "json"},
            timeout=8,
        )
        if oe.ok:
            ojson = oe.json()
            if ojson.get("title"):
                return {
                    "id": vid,
                    "title": ojson.get("title"),
                    "uploader": ojson.get("author_name"),
                    "channel": ojson.get("author_name"),
                    "channel_url": ojson.get("author_url") or "",
                    "description": "",
                    "tags": [],
                    "playable_in_embed": True,
                    "availability": "public",
                    "note": (
                        "Limited metadata retrieved via YouTube oEmbed because YouTube blocked full "
                        "extraction from this server IP. Configure YOUTUBE_API_KEY or YTDLP_COOKIES_FILE "
                        "for full counts, tags, and download streams."
                    ),
                }, "youtube_oembed"
    except Exception:
        pass

    return {}, ""


def fetch_video_metadata(url_or_id: str) -> Dict[str, Any]:
    """
    Fetch rich public video metadata via YouTube Data API v3 (if YOUTUBE_API_KEY is configured)
    and/or yt-dlp extractor. Distinguishes verified fields from unavailable ones.
    """
    parsed = parse_youtube_url(url_or_id)
    vid = parsed.get("video_id")
    if not vid:
        raise ValueError(parsed["errors"][0] if parsed["errors"] else "Invalid YouTube video URL or ID.")

    cache_key = f"video_meta:{vid}"
    cached = cache_get(cache_key)
    if cached:
        return cached

    yt_api_key = os.environ.get("YOUTUBE_API_KEY", "").strip()
    source_used = "yt-dlp"

    import yt_dlp
    ydl_opts = get_ydl_base_opts()
    ydl_opts["extract_flat"] = False

    data: Dict[str, Any] = {}
    ydl_error: Optional[str] = None
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            data = ydl.extract_info(f"https://www.youtube.com/watch?v={vid}", download=False) or {}
    except Exception as e:
        ydl_error = str(e)

    # Supplement or fallback with YouTube Data API v3 if key is available
    api_item: Dict[str, Any] = {}
    if yt_api_key:
        try:
            r = requests.get(
                "https://www.googleapis.com/youtube/v3/videos",
                params={
                    "part": "snippet,contentDetails,statistics,status,liveStreamingDetails,topicDetails",
                    "id": vid,
                    "key": yt_api_key,
                },
                timeout=10,
            )
            if r.ok:
                items = r.json().get("items", [])
                if items:
                    api_item = items[0]
                    source_used = "youtube_data_api_v3+yt-dlp" if data else "youtube_data_api_v3"
        except Exception:
            pass

    if not data and not api_item:
        fallback_data, fallback_source = _fetch_watch_html_or_oembed_fallback(vid)
        if fallback_data:
            data = fallback_data
            source_used = fallback_source

    if not data and not api_item:
        # Handle private / unavailable / deleted status cleanly
        raise RuntimeError(ydl_error or "Video is unavailable, private, or deleted.")

    snippet = api_item.get("snippet", {})
    stats = api_item.get("statistics", {})
    status_obj = api_item.get("status", {})
    content_details = api_item.get("contentDetails", {})

    # Available video qualities from yt-dlp formats
    fmts = data.get("formats", [])
    qmap = {"2160": "2160p", "1440": "1440p", "1080": "1080p", "720": "720p", "480": "480p", "360": "360p", "240": "240p"}
    seen = set()
    avail = []
    for f in fmts:
        h = str(f.get("height", ""))
        if h in qmap and qmap[h] not in seen:
            avail.append(qmap[h])
            seen.add(qmap[h])
    order = ["2160p", "1440p", "1080p", "720p", "480p", "360p", "240p"]
    avail = [q for q in order if q in avail] or ["720p", "480p", "360p"]

    title = snippet.get("title") or data.get("title") or "Unknown"
    description = snippet.get("description") if "description" in snippet else (data.get("description") or "")
    channel_title = snippet.get("channelTitle") or data.get("uploader") or data.get("channel") or "Unknown"
    channel_id = snippet.get("channelId") or data.get("channel_id") or ""
    channel_url = data.get("channel_url") or (f"https://www.youtube.com/channel/{channel_id}" if channel_id else "")
    uploader_id = data.get("uploader_id") or ""  # often @handle

    duration_sec = data.get("duration") or 0
    view_count = int(stats.get("viewCount") or data.get("view_count") or 0)
    like_count_raw = stats.get("likeCount") if "likeCount" in stats else data.get("like_count")
    like_count = int(like_count_raw) if like_count_raw is not None else None
    comment_count_raw = stats.get("commentCount") if "commentCount" in stats else data.get("comment_count")
    comment_count = int(comment_count_raw) if comment_count_raw is not None else None

    upload_date_raw = data.get("upload_date") or ""  # YYYYMMDD
    published_iso = snippet.get("publishedAt") or ""
    if not published_iso and data.get("timestamp"):
        published_iso = datetime.fromtimestamp(data["timestamp"], tz=timezone.utc).isoformat()
    elif not published_iso and len(upload_date_raw) == 8:
        published_iso = f"{upload_date_raw[:4]}-{upload_date_raw[4:6]}-{upload_date_raw[6:8]}T00:00:00Z"

    tags = snippet.get("tags") or data.get("tags") or []
    categories = data.get("categories") or ([snippet["categoryId"]] if snippet.get("categoryId") else [])
    age_limit = data.get("age_limit") or (18 if content_details.get("contentRating", {}).get("ytRating") == "ytAgeRestricted" else 0)
    availability = data.get("availability") or status_obj.get("privacyStatus") or "public"
    playable_in_embed = status_obj.get("embeddable") if "embeddable" in status_obj else bool(data.get("playable_in_embed", True))
    is_live = bool(data.get("is_live") or snippet.get("liveBroadcastContent") == "live")
    was_live = bool(data.get("was_live"))
    chapters = data.get("chapters") or []

    # Extract hashtags & links from description
    hashtags = re.findall(r"(?:^|\s)(#[0-9A-Za-z_]+)", description)
    raw_links = list(dict.fromkeys(re.findall(r"https?://[^\s<>\"')]+", description)))

    def _categorize_url(u: str) -> str:
        ul = u.lower()
        if any(d in ul for d in ("amzn.to", "amazon.", "bit.ly", "geni.us", "shareasale", "ref=", "aff")):
            return "Affiliate / Shortlink"
        if any(d in ul for d in ("twitter.com", "x.com", "instagram.com", "tiktok.com", "facebook.com", "linkedin.com", "discord.gg", "t.me")):
            return "Social"
        if any(d in ul for d in ("github.com", "gitlab.com", "docs.", "npmjs.com", "pypi.org")):
            return "Code / Docs"
        if any(d in ul for d in ("youtube.com", "youtu.be")):
            return "YouTube"
        return "Website"

    categorized_links = [{"url": u, "category": _categorize_url(u)} for u in raw_links]
    live_status_label = "Live Broadcast" if is_live else ("Archived Live Stream" if was_live else "Standard Upload")

    result = {
        "id": vid,
        "video_id": vid,
        "title": title,
        "channel": channel_title,
        "channel_id": channel_id,
        "channel_url": channel_url,
        "handle": uploader_id if uploader_id.startswith("@") else None,
        "duration": fmt_dur(duration_sec),
        "duration_seconds": duration_sec,
        "views": str(view_count),
        "view_count": view_count,
        "like_count": like_count,
        "comment_count": comment_count,
        "published": upload_date_raw or published_iso[:10],
        "published_at": published_iso,
        "published_exact_utc": published_iso or upload_date_raw,
        "live_status": live_status_label,
        "release_timestamp": data.get("release_timestamp"),
        "thumbnail": f"https://img.youtube.com/vi/{vid}/maxresdefault.jpg",
        "available_qualities": avail,
        "description": description,
        "tags": tags,
        "hashtags": list(dict.fromkeys(hashtags)),
        "links": categorized_links,
        "raw_links": raw_links,
        "categories": categories,
        "age_limit": age_limit,
        "is_age_restricted": bool(age_limit and int(age_limit) >= 18),
        "availability": availability,
        "playable_in_embed": playable_in_embed,
        "is_live": is_live,
        "was_live": was_live,
        "chapters": chapters,
        "language": snippet.get("defaultAudioLanguage") or snippet.get("defaultLanguage") or data.get("language") or None,
        "license": status_obj.get("license") or data.get("license") or "Standard YouTube License",
        "source": source_used,
        "note": data.get("note"),
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
    }
    return cache_set(cache_key, result)

# ── Thumbnail Verification ────────────────────────────────────────────────────

THUMBNAIL_VARIANTS = [
    ("maxresdefault", "Max Resolution (HD/4K)", 1280, 720),
    ("sddefault", "Standard Definition (SD)", 640, 480),
    ("hqdefault", "High Quality (HQ)", 480, 360),
    ("mqdefault", "Medium Quality (MQ)", 320, 180),
    ("default", "Default Small", 120, 90),
]

def check_video_thumbnails(url_or_id: str) -> Dict[str, Any]:
    vid = extract_video_id(url_or_id)
    if not vid:
        raise ValueError("Invalid YouTube video URL or ID.")
    variants = []
    for key, label, w, h in THUMBNAIL_VARIANTS:
        img_url = f"https://img.youtube.com/vi/{vid}/{key}.jpg"
        available = False
        content_length = None
        try:
            r = requests.head(img_url, timeout=5)
            available = r.status_code == 200
            if r.headers.get("content-length"):
                content_length = int(r.headers["content-length"])
        except Exception:
            available = False
        variants.append({
            "key": key,
            "label": label,
            "width": w,
            "height": h,
            "url": img_url,
            "available": available,
            "size_bytes": content_length,
        })
    best_thumb = next((v["url"] for v in variants if v["available"]), variants[0]["url"])
    return {
        "video_id": vid,
        "best_thumbnail": best_thumb,
        "variants": variants,
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
    }

# ── Channel Resolution & Metadata ─────────────────────────────────────────────

def resolve_channel_info(url_or_input: str, include_uploads: int = 12) -> Dict[str, Any]:
    """
    Resolve a channel URL, @handle, channel ID, legacy username, or video URL into
    public channel metadata, avatars, banners, subscriber count, and recent uploads.
    """
    parsed = parse_youtube_url(url_or_input)
    s = (url_or_input or "").strip()

    # If a video URL was passed, first get the video's channel URL / ID
    target_channel_url = None
    resolved_from_video = None
    if parsed.get("video_id"):
        vmeta = fetch_video_metadata(parsed["video_id"])
        resolved_from_video = parsed["video_id"]
        if vmeta.get("channel_id"):
            target_channel_url = f"https://www.youtube.com/channel/{vmeta['channel_id']}"
        elif vmeta.get("channel_url"):
            target_channel_url = vmeta["channel_url"]
    elif parsed.get("canonical_channel_url"):
        target_channel_url = parsed["canonical_channel_url"]
    elif s.startswith("@"):
        target_channel_url = f"https://www.youtube.com/{s}"
    elif re.match(r"^[0-9A-Za-z_.-]{3,40}$", s):
        # Try as handle first
        target_channel_url = f"https://www.youtube.com/@{s}"
    else:
        raise ValueError(parsed["errors"][0] if parsed.get("errors") else "Invalid YouTube channel URL, handle, or video URL.")

    cache_key = f"channel_info:{target_channel_url}:{include_uploads}"
    cached = cache_get(cache_key)
    if cached:
        return cached

    import yt_dlp
    ydl_opts = get_ydl_base_opts()
    ydl_opts["extract_flat"] = "in_playlist"
    ydl_opts["playlistend"] = max(1, min(include_uploads, 50))

    info: Dict[str, Any] = {}
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(f"{target_channel_url}/videos", download=False) or {}
    except Exception:
        # Fallback to base channel URL without /videos tab
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(target_channel_url, download=False) or {}

    channel_id = info.get("channel_id") or info.get("id") or parsed.get("channel_id") or ""
    channel_name = info.get("channel") or info.get("uploader") or info.get("title") or "Unknown Channel"
    uploader_id = info.get("uploader_id") or parsed.get("handle") or ""
    sub_count = info.get("channel_follower_count")
    description = info.get("description") or ""
    view_count = info.get("view_count")

    # Extract avatars and banners from thumbnails list
    thumbs = info.get("thumbnails") or []
    avatars = []
    banners = []
    for t in thumbs:
        t_url = t.get("url", "")
        if not t_url:
            continue
        tid = str(t.get("id", "")).lower()
        w = t.get("width")
        h = t.get("height")
        if "avatar" in tid or "yt3.googleusercontent.com" in t_url or "yt3.ggpht.com" in t_url:
            if "banner" in tid or (w and h and w > h * 2):
                banners.append({"url": t_url, "width": w, "height": h, "id": tid})
            else:
                avatars.append({"url": t_url, "width": w, "height": h, "id": tid})
        elif "banner" in tid or (w and h and w > h * 2):
            banners.append({"url": t_url, "width": w, "height": h, "id": tid})

    # If we found an avatar URL from yt3, generate standard official size variants
    if avatars:
        base_avatar = avatars[-1]["url"]
        base_clean = re.sub(r"=s\d+[^/]*$", "", base_avatar)
        for sz in (88, 176, 512, 800):
            sized_url = f"{base_clean}=s{sz}-c-k-c0x00ffffff-no-rj"
            if not any(a.get("width") == sz for a in avatars):
                avatars.append({"url": sized_url, "width": sz, "height": sz, "id": f"s{sz}"})

    entries = info.get("entries") or []
    uploads = []
    for e in entries:
        if not e:
            continue
        vid = e.get("id")
        if not vid or len(str(vid)) != 11:
            continue
        vc = e.get("view_count")
        uploads.append({
            "video_id": vid,
            "title": e.get("title") or "Untitled",
            "duration": fmt_dur(e.get("duration")),
            "duration_seconds": e.get("duration") or 0,
            "view_count": vc,
            "views": vc,
            "url": f"https://www.youtube.com/watch?v={vid}",
            "thumbnail": f"https://img.youtube.com/vi/{vid}/hqdefault.jpg",
        })

    uploads_playlist_id = ("UU" + channel_id[2:]) if channel_id.startswith("UC") and len(channel_id) == 24 else None
    rss_feed_url = f"https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}" if channel_id.startswith("UC") else None
    sub_text = f"{sub_count:,}" if sub_count is not None else "Hidden"

    result = {
        "channel_id": channel_id,
        "channel_name": channel_name,
        "channel": channel_name,
        "title": channel_name,
        "handle": uploader_id if str(uploader_id).startswith("@") else (f"@{uploader_id}" if uploader_id and not uploader_id.startswith("UC") else None),
        "legacy_username": parsed.get("legacy_username"),
        "custom_url": parsed.get("custom_name"),
        "canonical_url": f"https://www.youtube.com/channel/{channel_id}" if channel_id.startswith("UC") else target_channel_url,
        "uploads_playlist_id": uploads_playlist_id,
        "rss_feed_url": rss_feed_url,
        "subscriber_count": sub_count,
        "subscribers": sub_count,
        "subscriber_text": sub_text,
        "subscribers_text": sub_text,
        "subscriber_count_rounded_note": "YouTube publicly rounds subscriber counts to 3 significant figures.",
        "description": description,
        "channel_view_count": view_count,
        "avatar": avatars[-1]["url"] if avatars else None,
        "banner": banners[-1]["url"] if banners else None,
        "avatars": avatars,
        "banners": banners,
        "recent_uploads": uploads,
        "recent_videos": uploads,
        "uploads_retrieved_count": len(uploads),
        "resolved_from_video_id": resolved_from_video,
        "source": "yt-dlp_public_metadata",
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
    }
    return cache_set(cache_key, result)

# ── Comments Retrieval, Search & Sentiment ────────────────────────────────────

POSITIVE_WORDS = {
    "great", "awesome", "amazing", "love", "helpful", "best", "thank", "thanks",
    "good", "excellent", "clear", "fantastic", "perfect", "brilliant", "useful",
    "incredible", "legend", "appreciate", "wonderful", "underrated", "fire", "goat"
}
NEGATIVE_WORDS = {
    "bad", "worst", "terrible", "useless", "boring", "fake", "clickbait", "wrong",
    "hate", "awful", "waste", "misleading", "confusing", "slow", "broken", "scam",
    "disappointed", "annoying", "loud", "trash", "garbage", "poor"
}

def fetch_video_comments(url_or_id: str, max_comments: int = 60) -> Dict[str, Any]:
    vid = extract_video_id(url_or_id)
    if not vid:
        raise ValueError("Invalid YouTube video URL or ID.")

    max_comments = max(10, min(max_comments, 200))
    cache_key = f"comments:{vid}:{max_comments}"
    cached = cache_get(cache_key)
    if cached:
        return cached

    import yt_dlp
    ydl_opts = get_ydl_base_opts()
    ydl_opts["getcomments"] = True
    ydl_opts["skip_download"] = True
    ydl_opts["extractor_args"] = {
        "youtube": {
            "player_client": ["web"],
            "max_comments": [str(max_comments), str(max_comments), "0", "0"],
            "comment_sort": ["top"],
        }
    }

    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(f"https://www.youtube.com/watch?v={vid}", download=False) or {}

    raw_comments = info.get("comments") or []
    comments = []
    for c in raw_comments[:max_comments]:
        ts = c.get("timestamp")
        iso_time = datetime.fromtimestamp(ts, tz=timezone.utc).isoformat() if ts else None
        likes_val = int(c.get("like_count") or 0)
        comments.append({
            "id": c.get("id") or "",
            "author": c.get("author") or "Anonymous",
            "author_id": c.get("author_id") or "",
            "author_thumbnail": c.get("author_thumbnail") or "",
            "author_is_uploader": bool(c.get("author_is_uploader")),
            "text": c.get("text") or "",
            "like_count": likes_val,
            "likes": likes_val,
            "is_favorited": bool(c.get("is_favorited")),
            "parent": c.get("parent") or "root",
            "published_at": iso_time,
            "time_text": c.get("_time_text") or (iso_time[:10] if iso_time else ""),
        })

    vtitle = info.get("title") or "Unknown"
    result = {
        "video_id": vid,
        "title": vtitle,
        "video_title": vtitle,
        "channel": info.get("uploader") or info.get("channel") or "",
        "thumbnail": f"https://img.youtube.com/vi/{vid}/hqdefault.jpg",
        "total_comment_count": info.get("comment_count"),
        "retrieved_count": len(comments),
        "comments": comments,
        "limitation_notice": f"Retrieved top {len(comments)} accessible public comments. Replies not fetched in top-level mode.",
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
    }
    return cache_set(cache_key, result)

def analyze_comments_sentiment(comments: List[Dict[str, Any]]) -> Dict[str, Any]:
    if not comments:
        return {
            "sample_size": 0,
            "total_analyzed": 0,
            "positive_pct": 0.0,
            "neutral_pct": 0.0,
            "negative_pct": 0.0,
            "positive_count": 0,
            "neutral_count": 0,
            "negative_count": 0,
            "top_topics": [],
            "praise_excerpts": [],
            "sample_positive": [],
            "complaint_excerpts": [],
            "questions": [],
        }

    pos_list, neu_list, neg_list, questions = [], [], [], []
    word_freq: Dict[str, int] = {}
    stopwords = {
        "the", "and", "for", "that", "this", "with", "you", "not", "are", "from",
        "your", "have", "was", "but", "all", "can", "just", "like", "what", "about",
        "video", "more", "out", "really", "very", "how", "when", "who", "why", "would",
        "there", "they", "their", "one", "get", "make", "know", "time", "some", "been"
    }

    for c in comments:
        txt = (c.get("text") or "").strip()
        if not txt:
            continue
        tokens = re.findall(r"[a-zA-Z]{3,}", txt.lower())
        pos_hits = sum(1 for t in tokens if t in POSITIVE_WORDS)
        neg_hits = sum(1 for t in tokens if t in NEGATIVE_WORDS)

        for t in tokens:
            if len(t) >= 4 and t not in stopwords and t not in POSITIVE_WORDS and t not in NEGATIVE_WORDS:
                word_freq[t] = word_freq.get(t, 0) + 1

        if "?" in txt:
            questions.append({"author": c.get("author"), "text": txt[:240], "likes": c.get("like_count", 0)})

        score = pos_hits - neg_hits
        entry = {"author": c.get("author"), "text": txt[:260], "likes": c.get("like_count", 0), "score": score}
        if score > 0:
            pos_list.append(entry)
        elif score < 0:
            neg_list.append(entry)
        else:
            neu_list.append(entry)

    total = max(1, len(pos_list) + len(neu_list) + len(neg_list))
    top_topics = [{"term": k, "count": v} for k, v in sorted(word_freq.items(), key=lambda x: x[1], reverse=True)[:12]]

    pos_sorted = sorted(pos_list, key=lambda x: (x["score"], x["likes"]), reverse=True)[:5]
    neg_sorted = sorted(neg_list, key=lambda x: (-x["score"], x["likes"]), reverse=True)[:5]

    return {
        "sample_size": total,
        "total_analyzed": len(pos_list) + len(neu_list) + len(neg_list),
        "positive_count": len(pos_list),
        "neutral_count": len(neu_list),
        "negative_count": len(neg_list),
        "positive_pct": round(100.0 * len(pos_list) / total, 1),
        "neutral_pct": round(100.0 * len(neu_list) / total, 1),
        "negative_pct": round(100.0 * len(neg_list) / total, 1),
        "top_topics": top_topics,
        "praise_excerpts": pos_sorted,
        "sample_positive": pos_sorted,
        "complaint_excerpts": neg_sorted,
        "questions": sorted(questions, key=lambda x: x["likes"], reverse=True)[:5],
        "methodology": "Lexicon-weighted sentiment classification across retrieved public comments.",
    }

# ── Search, Ranking & Discovery ───────────────────────────────────────────────

def youtube_search(query: str, max_results: int = 15, search_type: str = "video") -> Dict[str, Any]:
    q = (query or "").strip()
    if not q:
        raise ValueError("Search query cannot be empty.")
    max_results = max(1, min(max_results, 30))

    cache_key = f"yt_search:{search_type}:{max_results}:{q.lower()}"
    cached = cache_get(cache_key)
    if cached:
        return cached

    import yt_dlp
    ydl_opts = get_ydl_base_opts()
    ydl_opts["extract_flat"] = True

    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(f"ytsearch{max_results}:{q}", download=False) or {}

    entries = info.get("entries") or []
    results = []
    seen_channels = set()
    for idx, e in enumerate(entries, 1):
        if not e:
            continue
        vid = e.get("id") or ""
        channel_name = e.get("channel") or e.get("uploader") or "Unknown"
        channel_id = e.get("channel_id") or ""
        channel_url = e.get("channel_url") or e.get("uploader_url") or (f"https://www.youtube.com/channel/{channel_id}" if channel_id else "")

        if search_type == "channel":
            ckey = channel_id or channel_name
            if ckey in seen_channels:
                continue
            seen_channels.add(ckey)
            results.append({
                "position": len(results) + 1,
                "channel_name": channel_name,
                "channel_id": channel_id,
                "channel_url": channel_url,
                "sample_video_title": e.get("title"),
                "sample_video_id": vid,
                "thumbnail": f"https://img.youtube.com/vi/{vid}/mqdefault.jpg" if len(vid) == 11 else "",
            })
        else:
            results.append({
                "position": idx,
                "video_id": vid,
                "title": e.get("title") or "Untitled",
                "channel": channel_name,
                "channel_id": channel_id,
                "channel_url": channel_url,
                "duration": fmt_dur(e.get("duration")),
                "duration_seconds": e.get("duration") or 0,
                "view_count": e.get("view_count"),
                "url": f"https://www.youtube.com/watch?v={vid}",
                "thumbnail": f"https://img.youtube.com/vi/{vid}/mqdefault.jpg" if len(vid) == 11 else "",
            })

    out = {
        "query": q,
        "search_type": search_type,
        "result_count": len(results),
        "results": results,
        "source": "yt-dlp_ytsearch",
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
    }
    return cache_set(cache_key, out)

# ── SEO Score & Keyword Analysis ──────────────────────────────────────────────

def evaluate_video_seo(meta: Dict[str, Any], target_keyword: str = "") -> Dict[str, Any]:
    title = (meta.get("title") or "").strip()
    desc = (meta.get("description") or "").strip()
    tags: List[str] = meta.get("tags") or []
    hashtags: List[str] = meta.get("hashtags") or []
    chapters = meta.get("chapters") or []
    kw = (target_keyword or "").strip().lower()

    breakdown = []
    suggestions = []

    # 1. Title Length & Clarity (20 pts)
    t_len = len(title)
    if 40 <= t_len <= 70:
        t_score = 20
        t_note = f"Optimal title length ({t_len} characters)."
    elif 25 <= t_len <= 85:
        t_score = 14
        t_note = f"Acceptable title length ({t_len} chars); 40–70 chars is ideal before truncation."
        suggestions.append("Adjust title length to between 40 and 70 characters to prevent search truncation.")
    else:
        t_score = 7
        t_note = f"Suboptimal title length ({t_len} chars)."
        suggestions.append("Rewrite the title to be concise yet descriptive (40–70 characters).")
    breakdown.append({"criterion": "Title Length & Clarity", "score": t_score, "max_score": 20, "basis": t_note})

    # 2. Description Completeness (20 pts)
    d_words = len(desc.split())
    if d_words >= 150:
        d_score = 20
        d_note = f"Comprehensive description ({d_words} words)."
    elif d_words >= 50:
        d_score = 12
        d_note = f"Moderate description ({d_words} words). Aim for 150+ words for richer context."
        suggestions.append("Expand your video description to 150+ words with a clear summary and resource links.")
    elif d_words > 0:
        d_score = 5
        d_note = f"Very brief description ({d_words} words)."
        suggestions.append("Write a detailed 150–300 word description explaining key topics covered in the video.")
    else:
        d_score = 0
        d_note = "Description is empty."
        suggestions.append("Add a video description immediately; empty descriptions hurt search indexing.")
    breakdown.append({"criterion": "Description Depth", "score": d_score, "max_score": 20, "basis": d_note})

    # 3. Tags Usage (15 pts)
    tag_count = len(tags)
    if tag_count >= 10:
        tag_score = 15
        tag_note = f"{tag_count} video tags present."
    elif tag_count >= 3:
        tag_score = 9
        tag_note = f"{tag_count} tags found; adding 10–15 specific tags improves topical metadata."
        suggestions.append("Add more topical variations and misspellings to your video tags (aim for 10–15 tags).")
    else:
        tag_score = 2 if tag_count > 0 else 0
        tag_note = f"Only {tag_count} tags found."
        suggestions.append("Add 10–15 relevant tags to help with long-tail search and topic association.")
    breakdown.append({"criterion": "Metadata Tags", "score": tag_score, "max_score": 15, "basis": tag_note})

    # 4. Keyword Alignment (20 pts)
    if kw:
        in_title = kw in title.lower()
        in_desc = kw in desc[:400].lower()
        in_tags = any(kw in t.lower() for t in tags)
        kw_score = (10 if in_title else 0) + (6 if in_desc else 0) + (4 if in_tags else 0)
        kw_note = f"Target keyword '{target_keyword}': Title={'Yes' if in_title else 'No'}, First 400 chars of Desc={'Yes' if in_desc else 'No'}, Tags={'Yes' if in_tags else 'No'}."
        if not in_title:
            suggestions.append(f"Include your target keyword '{target_keyword}' naturally near the beginning of the title.")
        if not in_desc:
            suggestions.append(f"Include '{target_keyword}' within the first 2 sentences of the description.")
    else:
        # Check overlap between title words and description/tags
        title_words = {w for w in re.findall(r"[a-zA-Z0-9]{4,}", title.lower())}
        desc_words_set = {w for w in re.findall(r"[a-zA-Z0-9]{4,}", desc.lower())}
        overlap = len(title_words & desc_words_set)
        kw_score = min(20, overlap * 5) if title_words else 10
        kw_note = f"{overlap} core title keywords reinforced in the description."
        if overlap < 2:
            suggestions.append("Reinforce your primary title keywords in the opening paragraph of your description.")
    breakdown.append({"criterion": "Keyword Alignment", "score": kw_score, "max_score": 20, "basis": kw_note})

    # 5. Structure: Chapters, Hashtags & Links (15 pts)
    has_chapters = len(chapters) > 0 or bool(re.search(r"\b\d{1,2}:\d{2}\b", desc))
    has_hashtags = 1 <= len(hashtags) <= 15
    has_links = len(meta.get("links") or []) > 0
    s_score = (7 if has_chapters else 0) + (4 if has_hashtags else 0) + (4 if has_links else 0)
    s_note = f"Timestamps/Chapters={'Yes' if has_chapters else 'No'}, Hashtags={len(hashtags)}, External Links={len(meta.get('links') or [])}."
    if not has_chapters:
        suggestions.append("Add timestamps (e.g., 00:00 Intro) in the description to enable Google/YouTube key moments.")
    if not has_hashtags:
        suggestions.append("Include 3–5 relevant #hashtags at the end of your description.")
    breakdown.append({"criterion": "Chapters, Hashtags & Links", "score": s_score, "max_score": 15, "basis": s_note})

    # 6. High-Res Thumbnail & HD Video (10 pts)
    has_hd = any(q in (meta.get("available_qualities") or []) for q in ("1080p", "1440p", "2160p"))
    hd_score = 10 if has_hd else 5
    hd_note = "1080p+ HD stream available." if has_hd else "Below 1080p resolution."
    breakdown.append({"criterion": "HD Quality & Thumbnail", "score": hd_score, "max_score": 10, "basis": hd_note})

    total_score = sum(b["score"] for b in breakdown)
    normalized_breakdown = [
        {
            "criterion": b["criterion"],
            "metric": b["criterion"],
            "score": b["score"],
            "max_score": b["max_score"],
            "max": b["max_score"],
            "basis": b["basis"],
            "advice": b["basis"],
        }
        for b in breakdown
    ]
    return {
        "total_score": total_score,
        "max_score": 100,
        "grade": "A" if total_score >= 85 else ("B" if total_score >= 70 else ("C" if total_score >= 50 else "D")),
        "breakdown": normalized_breakdown,
        "suggestions": suggestions,
        "disclaimer": "This heuristic score evaluates public metadata completeness and keyword alignment. It is not an official YouTube ranking metric.",
    }

# ── Deleted / Unavailable Video Archive Lookup ────────────────────────────────

def lookup_deleted_or_archived_video(url_or_id: str) -> Dict[str, Any]:
    vid = extract_video_id(url_or_id)
    if not vid:
        raise ValueError("Please provide a valid YouTube video URL or 11-character Video ID.")

    canonical_url = f"https://www.youtube.com/watch?v={vid}"
    live_status = "unknown"
    live_metadata = None
    try:
        live_metadata = fetch_video_metadata(vid)
        live_status = "live_and_accessible"
    except Exception as e:
        live_status = f"unavailable ({str(e)[:120]})"

    # Query Internet Archive Wayback Availability API
    wayback_snapshots = []
    try:
        wb_res = requests.get(
            "https://archive.org/wayback/available",
            params={"url": canonical_url},
            timeout=8,
        )
        if wb_res.ok:
            closest = wb_res.json().get("archived_snapshots", {}).get("closest")
            if closest and closest.get("url"):
                wayback_snapshots.append({
                    "timestamp": closest.get("timestamp"),
                    "archive_url": closest.get("url"),
                    "status": closest.get("status"),
                })
    except Exception:
        pass

    # Also query CDX API for up to 10 historical captures
    try:
        cdx_res = requests.get(
            "https://web.archive.org/cdx/search/cdx",
            params={
                "url": f"youtube.com/watch?v={vid}",
                "output": "json",
                "limit": 10,
                "fl": "timestamp,original,statuscode,mimetype",
            },
            timeout=8,
        )
        if cdx_res.ok:
            rows = cdx_res.json()
            if len(rows) > 1:
                for row in rows[1:]:
                    ts, orig, code, mime = row[0], row[1], row[2], row[3]
                    archive_link = f"https://web.archive.org/web/{ts}/{orig}"
                    if not any(s.get("timestamp") == ts for s in wayback_snapshots):
                        wayback_snapshots.append({
                            "timestamp": ts,
                            "archive_url": archive_link,
                            "status": code,
                            "mimetype": mime,
                        })
    except Exception:
        pass

    wayback_search_url = f"https://web.archive.org/web/*/https://www.youtube.com/watch?v={vid}"
    return {
        "video_id": vid,
        "canonical_url": canonical_url,
        "currently_live": live_status == "live_and_accessible",
        "currently_available": live_status == "live_and_accessible",
        "live_status": live_status,
        "live_metadata": live_metadata,
        "wayback_snapshots": wayback_snapshots,
        "cdx_snapshots": wayback_snapshots,
        "wayback_search_url": wayback_search_url,
        "archive_search_url": wayback_search_url,
        "limitation_notice": "Archive records come from the public Internet Archive (Wayback Machine). Original video files or never-archived private videos cannot be recovered.",
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
    }

# ── Audio BPM Estimation ──────────────────────────────────────────────────────

def detect_audio_bpm_from_bytes(audio_bytes: bytes, filename: str = "audio.wav") -> Dict[str, Any]:
    """
    Decode audio bytes via FFmpeg to 11025Hz mono 16-bit PCM WAV, compute onset energy envelope,
    and run autocorrelation across 60–180 BPM to detect tempo.
    """
    import numpy as np
    with tempfile.TemporaryDirectory() as tmpdir:
        in_path = Path(tmpdir) / filename
        out_wav = Path(tmpdir) / "decoded.wav"
        in_path.write_bytes(audio_bytes)

        # Convert first 60 seconds to 11025Hz mono PCM WAV via ffmpeg
        cmd = [
            "ffmpeg", "-y", "-i", str(in_path),
            "-t", "60", "-ac", "1", "-ar", "11025",
            "-f", "wav", str(out_wav)
        ]
        proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30)
        if proc.returncode != 0 or not out_wav.exists():
            raise RuntimeError("Could not decode audio file with FFmpeg. Please upload a valid MP3, WAV, M4A, or OGG file.")

        with wave.open(str(out_wav), "rb") as wf:
            sr = wf.getframerate()
            n_frames = wf.getnframes()
            raw_pcm = wf.readframes(n_frames)

    samples = np.frombuffer(raw_pcm, dtype=np.int16).astype(np.float32)
    if len(samples) < sr * 4:
        raise ValueError("Audio clip must be at least 4 seconds long to estimate BPM reliably.")

    # Compute short-time energy envelope (hop = 256 samples ~ 23.2ms)
    hop = 256
    n_hops = len(samples) // hop
    trimmed = samples[: n_hops * hop].reshape((n_hops, hop))
    energy = np.sqrt(np.mean(trimmed ** 2, axis=1))
    # First-order positive difference (onset strength)
    onset = np.maximum(0.0, np.diff(energy))
    onset = onset - np.mean(onset)

    # Autocorrelation over BPM range 60..185
    env_sr = sr / hop
    ac = np.correlate(onset, onset, mode="full")[len(onset) - 1 :]

    min_lag = int(round(env_sr * 60.0 / 185.0))
    max_lag = min(len(ac) - 1, int(round(env_sr * 60.0 / 60.0)))
    if max_lag <= min_lag:
        raise ValueError("Unable to compute tempo range on this audio sample.")

    window = ac[min_lag : max_lag + 1].copy()
    lags = np.arange(min_lag, max_lag + 1, dtype=np.float32)
    lag_bpms = 60.0 * env_sr / lags
    # Standard perceptual tempo prior centered at 120 BPM to resolve 2x subharmonic ambiguity
    prior = np.exp(-0.5 * (np.log2(lag_bpms / 120.0) / 0.55) ** 2)
    weighted_window = window * prior
    best_idx = int(np.argmax(weighted_window)) + min_lag
    bpm = 60.0 * env_sr / best_idx

    # Confidence heuristic from peak prominence
    peak_val = float(ac[best_idx])
    mean_val = float(np.mean(np.abs(window))) + 1e-6
    confidence = min(0.95, max(0.35, (peak_val / mean_val - 1.0) / 6.0))

    rounded_bpm = round(bpm, 1)
    return {
        "bpm": rounded_bpm,
        "bpm_rounded": int(round(bpm)),
        "half_time_bpm": round(bpm / 2.0, 1),
        "double_time_bpm": round(bpm * 2.0, 1),
        "confidence": round(confidence, 2),
        "duration_analyzed_seconds": round(len(samples) / sr, 1),
        "methodology": "Onset-energy autocorrelation over 60–185 BPM range using 11.025 kHz PCM audio.",
    }
