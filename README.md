# RescueByte — Surplus Food Rescue, Advisory AI Screening & 5 km Dispatch Platform

**Live Deployed Website:** [https://rescuebyte.onrender.com](https://rescuebyte.onrender.com)  
**Blueprint Dashboard:** `https://dashboard.render.com/blueprint/exs-dc8ocrvf3r2c73fh48n0`

[![Deploy Full Stack to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/krish3567/RescueByte)

> **Don't waste the food — give it to NGOs who feed people in need.**
>
> RescueByte is a full-stack community logistics platform built with **Next.js 15 (App Router)**, **FastAPI**, **SQLite (WAL)**, and **Google Gemini Vision API**. Anyone can scan food photos free for visual freshness indicators, verified shops and bakeries can list surplus food with tray proof, verified NGOs within **5 km** claim batches, and registered volunteers complete a mandatory **5-check physical arrival inspection** and **single-use QR / 6-character handover code** before delivery.

---

## Core Capabilities & Workflow

1. **Free Public Food Photo Scan (`POST /api/v1/public/photo-check`)**
   - Visitors on `/` do **not** need an account to scan via device camera (`getUserMedia`) or upload a food image (`JPEG`, `PNG`, `WebP`).
   - All EXIF/GPS metadata is stripped in memory (`Pillow` raw-pixel re-encoding) before routing to **Google Gemini Vision (`gemini-3.5-flash-lite`)** or deterministic offline `FALLBACK`.
   - **Safety Boundary:** Visual AI is **advisory only**—it reports visible condition indicators and concerns, triggers human review when needed, and **never** certifies food as microbiologically safe to eat.

2. **Verified Shop / Donor Onboarding & Proof of Donation (`POST /api/v1/auth/register-donor`)**
   - Kitchens, bakeries, hotels, and catering shops self-verify using shop details, street address, and business/food-license proof reference (`FSSAI` / shop proof ID).
   - Exact pickup addresses remain private until a verified NGO claims the batch.

3. **5 km Geo-Matched Dispatch & NGO Partner Network (`GET /api/v1/ngos/nearby`, `POST /api/v1/auth/register-ngo`)**
   - Haversine great-circle radius matching filters verified NGOs within **5 km**, enforcing dietary compatibility, capacity (kg), and local operating hours (`Asia/Kolkata`).
   - Atomic SQLite WAL conditional `UPDATE` prevents race conditions so concurrent NGO claims always yield an exact single winner.
   - New community kitchens and shelters can register on `/login?tab=ngo`, inspect open dispatches on `/dispatch`, and claim batches.

4. **Volunteer Registration, 5-Check Inspection & Single-Use Handover (`POST /api/v1/auth/register-volunteer`)**
   - Volunteers join a partner NGO on `/login?tab=volunteer` and manage pickup tasks on `/volunteer`.
   - Mandatory 5-point on-site physical audit covers **temperature**, **packaging integrity**, **smell/spoilage inspection**, **expiry/time checks**, and **measured weight (kg)**.
   - Passing physical inspection unlocks a cryptographic one-time **QR payload + 6-character OTP** (`HandoverToken`) verified with `hmac.compare_digest`.

5. **Report Management, Admin Audit Log & Real-Time SSE**
   - `/reports` reconciles daily delivered vs declared weights (`kg`), calculates recovery percentage, supports status filters (`All`, `Completed`, `In dispatch`, `Rejected`), exports **RFC 4180 CSV** (`/api/v1/reports/eod.csv`), and formats clean printable EOD audits.
   - Server-Sent Events (`/api/v1/events`) push real-time status notifications to connected operators.

---

## System Architecture

```
Browser (Next.js 15 / React 19 / Tailwind CSS v4)
   │  Same-origin HTTP + Cookies + CSRF + SSE
   ▼
Next.js App Server (:3000)  ── rewrite /api/v1/* ──▶  FastAPI Application (:8000)
                                                        ├── Auth (Argon2id + Signed Cookies + CSRF)
                                                        ├── Rules Engine & State Machine (15 ORM tables)
                                                        ├── Haversine Geo Matching + Timeout Sweeper
                                                        ├── Pillow EXIF Sanitizer + QR Generator
                                                        ├── AIProviderCoordinator (Gemini -> Fallback)
                                                        └── SQLite (WAL Mode, Alembic Migrations)
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | Next.js 15, React 19, TypeScript 5, Tailwind CSS v4, Lucide Icons, Motion, Leaflet + `jsQR` |
| **Typography** | Fontshare `Cabinet Grotesk` & `Satoshi` (self-hosted `.woff2`), `@fontsource/uncut-sans` (`tabular-nums`), `@fontsource/ibm-plex-mono` |
| **Backend API** | FastAPI, Pydantic v2, Uvicorn, SQLAlchemy 2.x, Alembic |
| **Database** | SQLite with WAL journaling (`rescuebyte.db`) |
| **Security & Media** | Argon2id password hashing (`argon2-cffi`), `itsdangerous` signed session cookies, `X-CSRF-Token`, Pillow raw-pixel EXIF/GPS removal |
| **Vision AI** | Google Gemini API (`google-genai`, default `gemini-3.5-flash-lite`) with graceful offline fallback |
| **Testing & Audit** | `pytest` (164 backend tests), Playwright E2E (`rescue_flow.spec.ts`), `impeccable detect` |

---

## Project Structure

```
├── backend/
│   ├── alembic/                 # Schema migrations
│   ├── app/
│   │   ├── api/                 # auth, donations, donation_actions, health/public, ngos, reports, events, admin
│   │   ├── db/                  # SQLAlchemy models (15 entities), WAL session setup, seed helpers
│   │   ├── schemas/             # Pydantic request/response contracts
│   │   ├── services/            # AI coordinator, auth/CSRF, claim locking, geo, handover QR, media sanitizer, rules engine
│   │   └── workers/             # Async background timeout & retention sweeper
│   ├── tests/                   # 164 unit, security, concurrency & lifecycle pytest cases
│   └── requirements.txt
├── frontend/
│   ├── public/
│   │   ├── fonts/               # Self-hosted Cabinet Grotesk & Satoshi .woff2 weights
│   │   └── images/              # Custom shield crest emblem & editorial photography
│   ├── src/
│   │   ├── app/                 # /, /login, /donate, /dispatch, /volunteer, /review, /reports, /admin, /donations/[id]
│   │   ├── components/          # AppShell, BrandLogo, PhotoScanUpload, AdvisoryPanel, InspectionForm, HandoverPanel, LeafletMap
│   │   └── lib/                 # api-client (CSRF), auth-context, pending-photo, SSE client, formatters
│   ├── tests/e2e/               # End-to-end Playwright rescue & responsive QA suite
│   └── next.config.ts           # Same-origin /api/v1/* rewrite to BACKEND_INTERNAL_URL
├── render.yaml                  # 1-Click Render Blueprint (FastAPI backend + Next.js web)
├── DESIGN.md                    # Color tokens, typography scale & layout craft rules
├── PRD.md                       # Safety guardrails, state transitions & requirements
└── .env.example                 # Configuration template
```

---

## Running Locally (Windows / macOS / Linux)

### 1. Configure Environment
```bash
cp .env.example .env
```
Edit `.env` to add a Google Gemini API key (or leave blank for deterministic `FALLBACK` mode):
```env
DEMO_MODE=false
AI_PROVIDER=auto
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_API_KEY=your_key_here
```

### 2. Backend (`http://127.0.0.1:8000`)
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000
```
Windows helper script: `.\start_backend.ps1` (or `.\start_rescuebyte.ps1` for unified startup).

### 3. Frontend (`http://localhost:3000`)
```bash
cd frontend
npm install
npm run build
npm run start -- --port 3000
```
Open **http://localhost:3000** (`localhost:3000/api/v1/*` proxies automatically to FastAPI).

### Starter Accounts (Local Verification)
Password for seeded local profiles (`RescueByteDemo!2026`) or use **Instant role switch** / self-service **Verify shop**, **Register volunteer**, or **Partner NGO** on `/login`:
- **Donor Kitchen:** `donor@saffron.local`
- **NGO Coordinator:** `ngo@asha.local`
- **Volunteer:** `volunteer@asha.local`
- **Admin:** `admin@rescuebyte.local`

---

## Automated Testing

**Backend (`164 passed`):**
```bash
cd backend
pytest -v
```

**Frontend Typecheck, Lint, Build & Playwright E2E:**
```bash
cd frontend
npm run typecheck
npm run lint
npm run build
npm run test:e2e
```

---

## Cloud Deployment (Frontend + Backend Connected)

Because RescueByte pairs a **Next.js 15 server** with a **Python FastAPI + SQLite + Gemini API backend**, use the included [`render.yaml`](render.yaml) Blueprint to deploy **both** services together with automatic `BACKEND_INTERNAL_URL` wiring:

1. Click **[Deploy to Render](https://render.com/deploy?repo=https://github.com/krish3567/RescueByte)**.
2. Enter your `GEMINI_API_KEY` when prompted.
3. Once `rescuebyte-web` finishes deploying, set the repository's Website URL in GitHub to your live `.onrender.com` URL.
