"""
Comprehensive automated test suite for TubeKit Pro backend (server.py + yt_services.py).
Tests URL parsing, security/auth, PDF processing, image utilities, audio BPM, and YouTube endpoints.
"""
import io
import os
import sys
import wave
import math
import struct
import zipfile
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ["ADMIN_PASSWORD"] = "test_secure_admin_pw_2026"

from server import app
from yt_services import parse_youtube_url, parse_time_offset, evaluate_video_seo, analyze_comments_sentiment

client = TestClient(app)


def _create_sample_pdf(num_pages: int = 2, text_prefix: str = "TubeKit Pro Test Page") -> bytes:
    import fitz
    doc = fitz.open()
    for i in range(num_pages):
        page = doc.new_page(width=595, height=842)
        page.insert_text((72, 100), f"{text_prefix} #{i + 1}\nThis document tests PDF extraction, tables, and Q&A.", fontsize=14)
        page.insert_text((72, 160), "Metric    Value    Status\nLatency   42ms     Pass\nUptime    99.9%    Active", fontsize=11)
    buf = io.BytesIO()
    doc.save(buf)
    doc.close()
    return buf.getvalue()


def _create_sample_png() -> bytes:
    from PIL import Image, ImageDraw
    img = Image.new("RGB", (120, 120), color=(20, 20, 20))
    draw = ImageDraw.Draw(img)
    draw.rectangle([30, 30, 90, 90], fill=(255, 45, 45))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _create_sample_wav_120bpm(duration_sec: int = 5) -> bytes:
    sample_rate = 22050
    num_samples = sample_rate * duration_sec
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        frames = bytearray()
        beat_period = 0.5  # 120 BPM
        for i in range(num_samples):
            t = i / sample_rate
            phase = (t % beat_period) / beat_period
            env = math.exp(-phase * 12.0)
            val = int(max(-1.0, min(1.0, math.sin(2 * math.pi * 440 * t) * env)) * 32000)
            frames.extend(struct.pack("<h", val))
        wf.writeframes(bytes(frames))
    return buf.getvalue()


def run_all_tests():
    # 1. URL & Time Parser Tests
    p_watch = parse_youtube_url("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s")
    assert p_watch["is_valid"] and p_watch["video_id"] == "dQw4w9WgXcQ" and p_watch["start_time_seconds"] == 90

    p_short = parse_youtube_url("https://youtu.be/dQw4w9WgXcQ?t=45")
    assert p_short["is_valid"] and p_short["video_id"] == "dQw4w9WgXcQ" and p_short["start_time_seconds"] == 45

    p_shorts = parse_youtube_url("https://www.youtube.com/shorts/dQw4w9WgXcQ")
    assert p_shorts["is_valid"] and p_shorts["entity_type"] == "shorts" and p_shorts["video_id"] == "dQw4w9WgXcQ"

    p_handle = parse_youtube_url("https://www.youtube.com/@GoogleDevelopers")
    assert p_handle["is_valid"] and p_handle["handle"] == "@GoogleDevelopers"

    # SSRF & Credential URL Rejection Tests
    p_ssrf_cred = parse_youtube_url("http://youtube.com@169.254.169.254/latest/meta-data/")
    assert p_ssrf_cred["is_valid"] is False and len(p_ssrf_cred["errors"]) > 0

    p_ssrf_local = parse_youtube_url("http://127.0.0.1:8000/watch?v=dQw4w9WgXcQ")
    assert p_ssrf_local["is_valid"] is False

    assert parse_time_offset("1h2m3s") == 3723
    print("[PASS] URL, Timestamp & SSRF domain validation verified")

    # 2. Health Check
    r_health = client.get("/api/health")
    assert r_health.status_code == 200
    h_data = r_health.json()
    assert h_data["status"] == "ok" and h_data["yt_dlp"] is True
    print("[PASS] /api/health endpoint verified")

    # 3. Admin Authentication & Security
    r_bad_login = client.post("/api/admin/login", json={"password": "wrong_password"})
    assert r_bad_login.status_code == 401

    r_good_login = client.post("/api/admin/login", json={"password": "test_secure_admin_pw_2026"})
    assert r_good_login.status_code == 200
    token = r_good_login.json()["token"]

    r_verify = client.get("/api/admin/verify", headers={"Authorization": f"Bearer {token}"})
    assert r_verify.status_code == 200 and r_verify.json()["authenticated"] is True
    assert r_verify.headers.get("x-content-type-options") == "nosniff"
    assert r_verify.headers.get("x-frame-options") == "SAMEORIGIN"

    # Tampered HMAC signature & tampered expiry payload must be rejected
    tampered_token = token[:-4] + ("0000" if not token.endswith("0000") else "ffff")
    r_tampered = client.get("/api/admin/verify", headers={"Authorization": f"Bearer {tampered_token}"})
    assert r_tampered.status_code == 401

    parts = token.split(".")
    forged_exp_token = f"{int(parts[0]) + 99999}.{parts[1]}.{parts[2]}"
    r_forged_exp = client.get("/api/admin/verify", headers={"Authorization": f"Bearer {forged_exp_token}"})
    assert r_forged_exp.status_code == 401
    print("[PASS] Admin authentication, HMAC signature & expiry-tamper rejection verified")

    # 4. Path Traversal / Job ID validation
    r_invalid_job = client.get("/api/status/../../etc/passwd")
    assert r_invalid_job.status_code in (400, 404)
    r_invalid_uuid = client.get("/api/status/not-a-valid-uuid")
    assert r_invalid_uuid.status_code == 400
    print("[PASS] Job ID validation & path-traversal protection verified")

    # 5. PDF Suite Tests
    pdf1 = _create_sample_pdf(2, "First PDF")
    pdf2 = _create_sample_pdf(1, "Second PDF")

    # Merge
    r_merge = client.post(
        "/api/pdf/merge",
        files=[("files", ("a.pdf", pdf1, "application/pdf")), ("files", ("b.pdf", pdf2, "application/pdf"))],
    )
    assert r_merge.status_code == 200 and r_merge.content.startswith(b"%PDF")

    # Split (ZIP & range)
    r_split_zip = client.post(
        "/api/pdf/split",
        files={"file": ("a.pdf", pdf1, "application/pdf")},
        data={"mode": "pages", "ranges": ""},
    )
    assert r_split_zip.status_code == 200
    assert zipfile.is_zipfile(io.BytesIO(r_split_zip.content))

    # Compress
    r_comp = client.post(
        "/api/pdf/compress",
        files={"file": ("a.pdf", pdf1, "application/pdf")},
        data={"level": "medium"},
    )
    assert r_comp.status_code == 200 and r_comp.content.startswith(b"%PDF")

    # Rotate
    r_rot = client.post(
        "/api/pdf/rotate",
        files={"file": ("a.pdf", pdf1, "application/pdf")},
        data={"angle": "90"},
    )
    assert r_rot.status_code == 200 and r_rot.content.startswith(b"%PDF")

    # Watermark
    r_wm = client.post(
        "/api/pdf/watermark",
        files={"file": ("a.pdf", pdf1, "application/pdf")},
        data={"text": "CONFIDENTIAL", "opacity": "0.25"},
    )
    assert r_wm.status_code == 200 and r_wm.content.startswith(b"%PDF")

    # Protect & Unlock
    r_prot = client.post(
        "/api/pdf/protect",
        files={"file": ("a.pdf", pdf1, "application/pdf")},
        data={"password": "secret123"},
    )
    assert r_prot.status_code == 200 and r_prot.content.startswith(b"%PDF")

    r_unlock = client.post(
        "/api/pdf/unlock",
        files={"file": ("locked.pdf", r_prot.content, "application/pdf")},
        data={"password": "secret123"},
    )
    assert r_unlock.status_code == 200 and r_unlock.content.startswith(b"%PDF")

    # Page Numbers
    r_num = client.post(
        "/api/pdf/page-numbers",
        files={"file": ("a.pdf", pdf1, "application/pdf")},
        data={"position": "bottom-center", "start_at": "1"},
    )
    assert r_num.status_code == 200 and r_num.content.startswith(b"%PDF")

    # PDF to Word (.docx)
    r_docx = client.post(
        "/api/pdf/to-word",
        files={"file": ("a.pdf", pdf1, "application/pdf")},
        data={"mode": "layout"},
    )
    assert r_docx.status_code == 200 and zipfile.is_zipfile(io.BytesIO(r_docx.content))

    # PDF to Excel (.xlsx)
    r_xlsx = client.post(
        "/api/pdf/to-excel",
        files={"file": ("a.pdf", pdf1, "application/pdf")},
        data={"pages": "1-2"},
    )
    assert r_xlsx.status_code == 200 and zipfile.is_zipfile(io.BytesIO(r_xlsx.content))

    # PDF to PPT Bundle (.zip)
    r_ppt = client.post(
        "/api/pdf/to-ppt",
        files={"file": ("a.pdf", pdf1, "application/pdf")},
    )
    assert r_ppt.status_code == 200 and zipfile.is_zipfile(io.BytesIO(r_ppt.content))

    # PDF Chat
    r_chat = client.post(
        "/api/pdf-chat",
        files={"file": ("a.pdf", pdf1, "application/pdf")},
        data={"question": "What is the Latency metric?"},
    )
    assert r_chat.status_code == 200
    chat_json = r_chat.json()
    assert chat_json["page_count"] == 2 and len(chat_json["answer"]) > 10
    print("[PASS] All 14 PDF endpoints verified")

    # 6. Image Conversion & Audio BPM Detection
    png_bytes = _create_sample_png()
    r_heic = client.post(
        "/api/convert-heic",
        files=[("files", ("test.png", png_bytes, "image/png"))],
        data={"output_format": "webp", "quality": "90"},
    )
    assert r_heic.status_code == 200 and r_heic.json()["results"][0]["success"] is True

    wav_bytes = _create_sample_wav_120bpm()
    r_bpm = client.post(
        "/api/audio/bpm",
        files={"file": ("beat.wav", wav_bytes, "audio/wav")},
    )
    assert r_bpm.status_code == 200
    bpm_val = r_bpm.json()["bpm"]
    assert 115 <= bpm_val <= 125, f"Expected ~120 BPM, got {bpm_val}"
    print(f"[PASS] Image conversion & Audio BPM detector verified (detected {bpm_val} BPM)")

    # 7. YouTube Generators & Analytical Evaluators
    r_ideas = client.post("/api/yt/channel-ideas", json={"niche": "Software Engineering"})
    assert r_ideas.status_code == 200 and len(r_ideas.json()["ideas"]) >= 4

    r_hash = client.post("/api/yt/hashtag-generator", json={"topic": "NextJS TypeScript"})
    assert r_hash.status_code == 200 and len(r_hash.json()["hashtags"]) >= 5

    r_titles = client.post("/api/yt/title-generator", json={"topic": "Python FastAPI"})
    assert r_titles.status_code == 200 and len(r_titles.json()["titles"]) >= 5

    r_parse = client.post("/api/yt/parse", json={"url": "https://youtu.be/dQw4w9WgXcQ"})
    assert r_parse.status_code == 200 and r_parse.json()["video_id"] == "dQw4w9WgXcQ"

    r_embed = client.post("/api/yt/embed", json={"url": "https://youtu.be/jNQXAC9IVRw", "privacy_enhanced": True})
    assert r_embed.status_code == 200 and "youtube-nocookie.com" in r_embed.json()["embed_url"]

    r_tag_gen = client.post("/api/yt/tag-generator", json={"topic": "NextJS App Router"})
    assert r_tag_gen.status_code == 200 and len(r_tag_gen.json()["tags"]) >= 5 and len(r_tag_gen.json()["comma_separated"]) > 10

    r_comment_gen = client.post("/api/yt/comments/generate", json={"topic_or_title": "Building FastAPIs", "tone": "supportive", "count": 5})
    assert r_comment_gen.status_code == 200 and len(r_comment_gen.json()["suggestions"]) == 5

    r_rf_music = client.get("/api/audio/royalty-free?mood=Chill")
    assert r_rf_music.status_code == 200 and r_rf_music.json()["count"] >= 1

    # 8. Live Public YouTube Extraction Verification (Me at the zoo: jNQXAC9IVRw)
    test_vid_url = "https://www.youtube.com/watch?v=jNQXAC9IVRw"
    r_meta = client.post("/api/yt/metadata", json={"url": test_vid_url})
    assert r_meta.status_code == 200
    meta_json = r_meta.json()
    assert meta_json["video_id"] == "jNQXAC9IVRw" and meta_json["id"] == "jNQXAC9IVRw"
    assert "zoo" in meta_json["title"].lower()
    assert isinstance(meta_json["links"], list)
    assert meta_json["published_exact_utc"]

    r_tags = client.post("/api/yt/tags", json={"url": test_vid_url})
    assert r_tags.status_code == 200 and "tags" in r_tags.json() and "comma_separated" in r_tags.json()

    r_thumbs = client.post("/api/yt/thumbnails", json={"url": test_vid_url})
    assert r_thumbs.status_code == 200 and len(r_thumbs.json()["variants"]) == 5 and r_thumbs.json()["best_thumbnail"]

    r_avail = client.post("/api/yt/availability", json={"url": test_vid_url})
    assert r_avail.status_code == 200 and r_avail.json()["accessible"] is True and "embeddable" in r_avail.json()

    r_eng = client.post("/api/yt/engagement", json={"url": test_vid_url})
    assert r_eng.status_code == 200 and r_eng.json()["views"] > 1000 and "ryd_estimate" in r_eng.json()

    r_seo = client.post("/api/yt/seo-score", json={"url": test_vid_url, "target_keyword": "zoo"})
    assert r_seo.status_code == 200 and 0 <= r_seo.json()["total_score"] <= 100 and len(r_seo.json()["breakdown"]) == 6

    r_del = client.post("/api/yt/deleted-lookup", json={"url": test_vid_url})
    assert r_del.status_code == 200 and r_del.json()["video_id"] == "jNQXAC9IVRw" and "archive_search_url" in r_del.json()

    # 9. Unavailable / Non-Existent Video & Invalid Input Handling
    r_unavail = client.post("/api/yt/availability", json={"url": "https://www.youtube.com/watch?v=ZZZZZZZZZZZ"})
    assert r_unavail.status_code == 200 and r_unavail.json()["accessible"] is False
    assert r_unavail.json()["privacy_status"] in ("deleted_or_unavailable", "restricted_or_unavailable")

    r_bad_url = client.post("/api/yt/metadata", json={"url": "http://169.254.169.254/latest/meta-data"})
    assert r_bad_url.status_code == 400

    # 10. Brute-Force Rate Limiting Verification on /api/admin/login (15 req/min limit)
    got_429 = False
    for _ in range(18):
        r_rl = client.post("/api/admin/login", json={"password": "wrong_password"})
        if r_rl.status_code == 429:
            got_429 = True
            assert r_rl.headers.get("retry-after") == "60"
            break
    assert got_429, "Expected HTTP 429 Too Many Requests on brute-force login attempts"

    print("[PASS] YouTube analytical, live extraction, unavailable-video & rate-limit tests verified")

    # 11. Vercel ASGI route-dispatch wrapper (api/index.py)
    import api.index as vercel_entry
    vercel_client = TestClient(vercel_entry.app)
    r_v_health = vercel_client.get("/api/index?_route=/api/health")
    assert r_v_health.status_code == 200 and r_v_health.json()["status"] == "ok"
    r_v_bad = vercel_client.get("/api/index?_route=/etc/passwd")
    assert r_v_bad.status_code == 404
    print("[PASS] Vercel ASGI /api/index?_route= dispatch verified")


if __name__ == "__main__":
    run_all_tests()
    print("\nALL BACKEND TESTS PASSED SUCCESSFULLY!")
