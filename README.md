# TubeKit Pro (v4.0)

**TubeKit Pro** is a full-stack YouTube analytics, media download, AI summarization, and PDF/image utility platform built with **Next.js 14.2 (App Router, TypeScript, Tailwind CSS)** and a **Python FastAPI** backend (`server.py` / `yt_services.py`).

---

## Key Capabilities

1. **43+ YouTube Creator & Analytics Tools (`/more-tools`)**
   - **Core Featured**: Monetization Checker, Channel ID Finder, YouTube Image Tool, Tag Extractor, Money Calculator, Shadowban Detector.
   - **Engagement & Comments**: Comments Viewer, Dislike Checker (Public metrics + Return YouTube Dislike estimate), Like Counter, Comment Finder, Comment Sentiment Analysis, Comment Generator.
   - **Video Info & Metadata**: Description Viewer, Thumbnail Viewer (all 5 resolutions verified), Private Video Checker, Link Viewer, Private YouTube Viewer, Channel History Viewer, Embed Viewer, Age Restricted Viewer, Metadata Viewer, Upload Date Finder, Deleted Video Finder (Wayback Machine & CDX API).
   - **SEO, Tags & Growth**: 100-Point SEO Score Checker, Keyword Finder, URL Finder, Tag Finder, Rank Checker, Find YouTube Channel, Channel Ideas, Hashtag Generator, Clickbait Title Generator.
   - **Revenue & Watch Time Calculators**: Watch Time & 4,000-Hr YPP Calculator, Views to Money, Video Money Calculator, Advanced Multi-Stream Money Calculator, Live Stream Calculator.
   - **Audio & Channel Utilities**: Audio/Video BPM Finder (FFmpeg + `numpy` onset autocorrelation), Royalty-Free Music WAV Synthesizer & Attribution Builder, YouTube Without Ads (`youtube-nocookie.com` theater player), Profile Downloader, Live Subscriber Count, and YouTube Insight Card Generator.
2. **Core Media Downloaders & AI Transcripts**
   - Up to 4K Video Downloader (`/youtube-downloader`, `/youtube-to-mp4`) and 320kbps Audio/MP3 Extractor (`/youtube-to-mp3`, `/youtube-audio-downloader`).
   - Timestamped Transcripts, SRT/VTT Subtitles, AI Video Summarizer, and YouTube-to-Notes (with automatic extractive NLP fallback when no LLM API key is configured).
3. **14-Tool PDF & Document Suite (`/pdf-tools`)**
   - Merge, Split, Compress, Rotate, Watermark, Protect, Unlock, Page Numbers, PDF to Word (`.docx`), PDF to Excel (`.xlsx`), PDF to Presentation Bundle (`.zip`), PDF to Image, JPG to PDF, and grounded PDF Chat AI with page citations.
4. **Local AI Image Utilities**
   - Background Remover (`/bg-remover` powered by `rembg`), Batch HEIC/HEIF Converter (`/heic-converter` powered by `Pillow` + `pillow-heif`), and SVG/Canvas Banner Studio (`/ai-image-generator`).

---

## Local Setup & Development

### 1. Prerequisites
- **Node.js** 18+ and npm
- **Python** 3.10+
- **FFmpeg** installed and available on `PATH` (used for audio extraction, stream merging, and BPM analysis)

### 2. Install Dependencies
```bash
# Install frontend packages
npm install

# Install Python backend packages
pip install -r requirements.txt
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env.local` and configure required values (`ADMIN_PASSWORD`, `ADMIN_TOKEN_SECRET`, and optional AI/Stripe keys):
```bash
cp .env.example .env.local
```

### 4. Start the Backend & Frontend
```bash
# Terminal 1: Start FastAPI backend on port 8000
python server.py
# Or via uvicorn directly:
# uvicorn server:app --host 0.0.0.0 --port 8000 --workers 1

# Terminal 2: Start Next.js frontend on port 3000
npm run dev
```
Open `http://localhost:3000` in your browser.

---

## Production Deployment Architecture

- **Frontend (Vercel)**: Deploy the Next.js app to Vercel with `BACKEND_URL` pointing to your persistent FastAPI host, plus `NEXT_PUBLIC_APP_URL`, `ALLOWED_ORIGINS`, `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID_PRO`, and `STRIPE_WEBHOOK_SECRET`.
- **Backend (Persistent Container / VPS — Render, Railway, Fly.io, or Docker VM)**: Install system `ffmpeg`, install `requirements.txt`, configure `ADMIN_PASSWORD`, `ADMIN_TOKEN_SECRET`, and `ALLOWED_ORIGINS`, and run:
  ```bash
  uvicorn server:app --host 0.0.0.0 --port 8000 --workers 1 --timeout-keep-alive 65
  ```
- See [`DEPLOYMENT_CHECKLIST.md`](./DEPLOYMENT_CHECKLIST.md) for the complete pre-launch, Stripe webhook, health-check, smoke-test, and rollback guide.

---

## Verification & Testing

```bash
# 1. Python syntax & import validation
python -m py_compile server.py yt_services.py api/index.py tests/test_backend.py

# 2. Run automated Python backend & live YouTube extraction test suite
python tests/test_backend.py

# 3. Run TypeScript compiler check
npx tsc --noEmit

# 4. Run ESLint check
npm run lint

# 5. Build production Next.js bundle
npm run build
```

See [`IMPLEMENTATION_STATUS.md`](./IMPLEMENTATION_STATUS.md) for the complete 43-tool verification matrix, security audit findings, and go/no-go assessment.
