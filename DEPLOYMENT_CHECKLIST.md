# TubeKit Pro — Production Launch & Deployment Checklist

This checklist covers pre-launch configuration, deployment topology, Stripe setup, post-deployment smoke tests, and rollback procedures for **TubeKit Pro (v4.0)**.

---

## 1. Production Architecture Overview

- **Frontend (Vercel)**: Next.js 14.2 App Router (`src/app/**`). Handles UI rendering, Stripe Checkout & Webhook verification (`/api/checkout`, `/api/stripe/webhook`, `/api/stripe/verify-session`), and proxies `/api/*` media/PDF/YouTube tool requests to `BACKEND_URL`.
- **Backend (Persistent Container / VPS — Render, Railway, Fly.io, or Docker VM)**: Python 3.11 FastAPI server (`server.py` + `yt_services.py`). Executes `yt-dlp`, `ffmpeg`, `youtube-transcript-api`, `PyMuPDF`, `pikepdf`, `reportlab`, `rembg`, and `pillow-heif`.
  - *Why a persistent backend is required*: Vercel serverless functions enforce a 60-second execution timeout, 512 MB ephemeral `/tmp` limit, and lack a system `ffmpeg` binary, making them unsuitable for multi-minute 1080p/4K video downloads or `rembg` ONNX segmentation.

---

## 2. Pre-Launch Environment Variables Checklist

### A. Frontend Environment Variables (Vercel Project Settings)

| Variable | Required | Production Value / Example | Purpose |
| :--- | :-: | :--- | :--- |
| `BACKEND_URL` | **Yes** | `https://api.yourdomain.com` | Base URL of your deployed FastAPI `server.py` instance (no trailing slash). |
| `NEXT_PUBLIC_APP_URL` | **Yes** | `https://yourdomain.com` | Canonical public origin validated for Stripe `success_url` and `cancel_url`. |
| `ALLOWED_ORIGINS` | **Yes** | `https://yourdomain.com,https://www.yourdomain.com` | Comma-separated origins allowed for checkout redirects. |
| `STRIPE_SECRET_KEY` | **Yes (for Billing)** | `sk_live_...` | Stripe live secret key for creating Checkout sessions and verifying payments. |
| `STRIPE_PRICE_ID_PRO` | **Yes (for Billing)** | `price_...` | Stripe recurring subscription Price ID for the Pro plan. |
| `STRIPE_WEBHOOK_SECRET` | **Yes (for Billing)** | `whsec_...` | Stripe webhook endpoint signing secret + HMAC key for entitlement tokens. |

### B. Backend Environment Variables (FastAPI Host — Render / Railway / Fly / VPS)

| Variable | Required | Production Value / Example | Purpose |
| :--- | :-: | :--- | :--- |
| `ALLOWED_ORIGINS` | **Yes** | `https://yourdomain.com,https://www.yourdomain.com` | Strict CORS allowlist for the FastAPI server. |
| `ADMIN_PASSWORD` | **Yes** | *(Strong 24+ char password)* | Administrator login password for `/admin` (`POST /api/admin/login`). |
| `ADMIN_TOKEN_SECRET` | **Yes** | *(64-char random hex secret)* | HMAC-SHA256 signing secret for admin bearer tokens. |
| `RATE_LIMIT_PER_MIN` | Optional | `120` | Sliding-window IP rate limit per minute for general endpoints. |
| `RATE_LIMIT_AUTH_PER_MIN` | Optional | `15` | Brute-force protection limit per minute for `/api/admin/login`. |
| `YOUTUBE_API_KEY` | Optional | `AIza...` | Official YouTube Data API v3 key (supplements `yt-dlp` metadata & exact UTC timestamps). |
| `GOOGLE_API_KEY` | Optional | `AIza...` | Google Gemini API key (`GEMINI_MODEL` defaults to `gemini-3.8-flash`). |
| `ANTHROPIC_API_KEY` | Optional | `sk-ant-...` | Anthropic Claude API key (fallback LLM provider). |
| `YTDLP_COOKIES_FILE` | Optional | `/etc/secrets/youtube_cookies.txt` | Optional Netscape-format cookies file if datacenter IPs encounter YouTube bot challenges. |

---

## 3. Backend Deployment Settings (FastAPI + FFmpeg)

1. **System Packages Required**:
   ```bash
   apt-get update && apt-get install -y ffmpeg python3-pip
   ```
2. **Python Dependencies**:
   ```bash
   pip install --no-cache-dir -r requirements.txt
   ```
3. **Production Startup Command**:
   > **Important**: Run a single worker (`--workers 1`) unless `jobs` and `admin_sessions` are backed by external Redis, because background download job status (`/api/status/{job_id}`) and temp files live in the worker's `/tmp/tubekit` directory.
   ```bash
   uvicorn server:app --host 0.0.0.0 --port 8000 --workers 1 --timeout-keep-alive 65
   ```
4. **Health Check Configuration**:
   - **Path**: `GET /api/health`
   - **Expected HTTP Status**: `200 OK`
   - **Expected Payload**: `{"status": "ok", "version": "4.0.0", "yt_dlp": true, ...}`
5. **Temporary Storage & Cleanup**:
   - Temp directory: `/tmp/tubekit` (automatically created on startup).
   - Upload size limit: `50 MB` (`MAX_UPLOAD_BYTES`).
   - Concurrency cap: `3` simultaneous video downloads (`download_semaphore`).
   - Automatic TTL cleanup: `cleanup_old_files(max_age_hours=12)` runs at startup, shutdown, and before each new download job, capping `jobs` retention at `250` entries.

---

## 4. Frontend Deployment Settings (Vercel)

1. **Framework Preset**: `Next.js`
2. **Build Command**: `npm run build`
3. **Install Command**: `npm install`
4. **Node.js Version**: `18.x` or `20.x`
5. **Pre-Deploy Verification**:
   - Ensure `.env` and `.env.local` are **not** committed (`git status --ignored`).
   - Confirm `BACKEND_URL` points to the live HTTPS URL of the FastAPI backend.

---

## 5. Stripe Production & Webhook Configuration

1. In the Stripe Dashboard, create your recurring **TubeKit Pro** product and copy its `price_...` ID into `STRIPE_PRICE_ID_PRO`.
2. Add a Webhook Endpoint in Stripe Dashboard:
   - **Endpoint URL**: `https://yourdomain.com/api/stripe/webhook`
   - **Events to listen to**:
     - `checkout.session.completed`
     - `customer.subscription.created`
     - `customer.subscription.updated`
     - `customer.subscription.deleted`
     - `invoice.payment_failed`
3. Copy the Webhook Signing Secret (`whsec_...`) into `STRIPE_WEBHOOK_SECRET` on Vercel.
4. **Test-Mode Validation Before Live Switch**:
   ```bash
   stripe listen --forward-to localhost:3000/api/stripe/webhook
   stripe trigger checkout.session.completed
   ```
5. **Multi-Instance Entitlement Note**:
   - `src/lib/stripe-entitlements.ts` issues HMAC-SHA256 signed `HttpOnly` cookies (`tubekit_pro_token`) after verifying `session_id` with `stripe.checkout.sessions.retrieve` and persists revocations to `/tmp/tubekit/stripe_entitlements.json`. On multi-instance serverless deployments (Vercel), instant cross-instance webhook revocation before the cookie's expiry requires backing `src/lib/stripe-entitlements.ts` with a shared Redis/Upstash or Postgres store.

---

## 6. Post-Deployment Smoke-Test Checklist

Run these checks immediately after deploying both services:

1. **Backend Health**:
   ```bash
   curl -i https://api.yourdomain.com/api/health
   ```
   Verify HTTP `200`, `"status": "ok"`, `"yt_dlp": true`, and `X-Content-Type-Options: nosniff`.
2. **Frontend Proxy Health**:
   ```bash
   curl -i https://yourdomain.com/api/health
   ```
   Verify Next.js `/api/health` proxies cleanly to `BACKEND_URL/api/health`.
3. **Admin Auth & Brute-Force Protection**:
   - Visit `https://yourdomain.com/admin`, test an invalid password (expect `401`), then log in with `ADMIN_PASSWORD` and confirm system health metrics load.
4. **Core YouTube Metadata & Tool Smoke Test**:
   - Open `/youtube-metadata-viewer`, paste `https://www.youtube.com/watch?v=jNQXAC9IVRw`, and verify title (`Me at the zoo`), exact UTC timestamp, and outbound links render.
   - Open `/youtube-dislike-checker`, `/youtube-seo-score-checker`, and `/youtube-url-finder` and verify live responses.
5. **PDF & Audio DSP Smoke Test**:
   - Upload a 2-page PDF on `/merge-pdf` and `/pdf-chat` and verify binary PDF download and grounded page Q&A.
   - Upload a short `.wav` or `.mp3` on `/youtube-bpm-finder` and verify BPM detection completes.
6. **Stripe Checkout Guard**:
   - Visit `https://yourdomain.com/success?session_id=cs_test_invalid123` and confirm the page **rejects** the unverified session (`Checkout Verification Required`).

---

## 7. Rollback Procedure

1. **Frontend (Vercel)**:
   - Open Vercel Dashboard → **Deployments** → select the last known-good production deployment → click **Promote to Production** (instant atomic rollback).
2. **Backend (Container / VPS)**:
   - Revert container image tag or run `git checkout <previous-commit-sha> && systemctl restart tubekit-backend` (or trigger previous deploy in Render/Railway dashboard).
   - Verify `GET /api/health` returns `200 OK`.
