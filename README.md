# RescueByte — Surplus Food Rescue, Google Gemini AI Screening & 5 km Dispatch Platform

**Live Website:** [https://rescuebyte.onrender.com](https://rescuebyte.onrender.com)  
**AI & Python Backend:** Python 3.12 + FastAPI backend connected live with the **Google Gemini API** (`google-genai`, model `gemini-3.5-flash-lite`)

> **Don't waste the food — give it to NGOs who feed people in need.**
>
> RescueByte is a full-stack community logistics platform powered by **Next.js 15 (App Router)**, a **Python FastAPI + SQLite (WAL) backend**, and the **Google Gemini API**. Everyone can browse freely without login walls: scan food photos via Gemini Vision to detect visible freshness or spoilage (`PASSED` vs `NOT PASSED`), submit surplus food with optional fair-price NGO stipends for low-cost child meal distribution, match verified NGOs within **5 km**, apply directly via **Be a Volunteer**, and verify custody with a mandatory **5-check physical audit** + **single-use 6-character OTP / QR**.

---

## Google Gemini API & Python Backend Integration

RescueByte's **Python backend (`backend/app/`)** invokes the official **`google-genai`** Python SDK against **`gemini-3.5-flash-lite`** via `AIProviderCoordinator` ([`backend/app/services/ai_provider.py`](backend/app/services/ai_provider.py)) with structured JSON output and automatic offline fallback:

1. **Public AI Food Photo Screening (`POST /api/v1/public/photo-check` in [`backend/app/api/health.py`](backend/app/api/health.py)):**
   - Strips EXIF/GPS metadata in memory via Pillow pixel re-encoding (`exif_stripped: true`).
   - Sends the sanitized image to **Google Gemini Vision (`gemini-3.5-flash-lite`)** to extract `food_labels`, `short_description`, `visible_concern_flags`, `requires_human_review`, `confidence`, and `advisory_note`.
   - **Verified Live Behavior:** Fresh food trays pass cleanly (`visible_concern_flags: []`, `confidence: 0.95`), whereas spoiled items (e.g., bruised/rotten fruit) return concern flags and trigger a **NOT PASSED** safety block on [`/donate`](https://rescuebyte.onrender.com/donate).
2. **Batch Submission Advisory Audit (`POST /api/v1/donations/{id}/submit` in [`backend/app/api/donations.py`](backend/app/api/donations.py)):**
   - Open to verified Donors, Volunteers, NGO Coordinators, and Admins; saves structured Gemini AI results into the `ai_analyses` table and routes edge cases cleanly.

---

## Core Capabilities & Workflow

1. **Open Public Browsing & Simple Discovery (`/`, `/donate`, `/dispatch`, `/volunteer`, `/reports`, `/admin`)**
   - Visitors inspect live Pass/Fail safety metrics (`InspectionRateCharts`), 4 quick-action tiles, and 3 workflow sample batches with zero upfront login blockers; authentication is requested only when submitting or executing custody transitions.
   - Real-time SVG donut and 5-gate horizontal bar charts clarify the exact Pass (`5/5 checks`) vs. Not Pass (`UNFIT_REJECT`) thresholds.

2. **Open Food Donation, Limits & Fair-Price NGO Stipend (`/donate`)**
   - Shows accepted vs. blocked donation quantities (`0.5 kg–250 kg`), runs live Gemini AI edible photo screening, collects person/contact verification details, preserves form drafts across sign-in, supports optional fair-price NGO stipends for low-cost child meal distribution, and notifies the coordination desk (`ks19782008@gmail.com`).

3. **5 km Geo-Matched Dispatch & NGO Partner Network (`/dispatch`, `POST /api/v1/auth/register-ngo`)**
   - Haversine great-circle matching connects verified NGOs within **5 km**, uses atomic SQLite WAL claim locking so concurrent claims yield a single winner, and lets NGOs log pickup ETAs and fair-price stipends.

4. **Be a Volunteer Application, 5-Check Inspection & Single-Use Handover (`/volunteer`, `POST /api/v1/auth/register-volunteer`)**
   - Public **Be a Volunteer** form emails applications directly to coordination (`ks19782008@gmail.com`).
   - On-site field inspection verifies **visual integrity**, **neutral odour**, **tamper-free seal**, **diet/use-by tags**, and **probe temperature**, followed by a cryptographic single-use QR / 6-character OTP verified with `hmac.compare_digest`.

5. **Report Management, Admin Audit Log & Real-Time SSE (`/reports`, `/admin`)**
   - Reconciles daily delivered vs. declared weights (`kg`), renders live Pass/Fail ratios, exports **RFC 4180 CSV** (`/api/v1/reports/eod.csv`), and pushes live Server-Sent Events (`/api/v1/events`).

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
| **Backend API** | Python 3.12, FastAPI, Pydantic v2, Uvicorn, SQLAlchemy 2.x, Alembic |
| **Database** | SQLite with WAL journaling (`rescuebyte.db`) |
| **Security & Media** | Argon2id password hashing (`argon2-cffi`), `itsdangerous` signed session cookies, `X-CSRF-Token`, Pillow raw-pixel EXIF/GPS removal |
| **Vision AI** | Google Gemini API (`google-genai`, `gemini-3.5-flash-lite`) with graceful offline fallback |
| **Testing & Audit** | `pytest` (167 backend tests), Playwright E2E (`rescue_flow.spec.ts`), `impeccable detect` |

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
│   ├── tests/                   # 167 unit, security, concurrency & lifecycle pytest cases
│   └── requirements.txt
├── frontend/
│   ├── public/
│   │   ├── fonts/               # Self-hosted Cabinet Grotesk & Satoshi .woff2 weights
│   │   └── images/              # Custom shield crest emblem & documentary photography
│   ├── src/
│   │   ├── app/                 # /, /login, /donate, /dispatch, /volunteer, /review, /reports, /admin, /donations/[id]
│   │   ├── components/          # AppShell, BrandLogo, InspectionRateCharts, PageBannerOverlay, PhotoScanUpload, AdvisoryPanel, InspectionForm, HandoverPanel, LeafletMap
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

**Backend (`167 passed`):**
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

## Live Hosting Architecture

RescueByte packages the **Next.js 15 server** and **Python FastAPI + SQLite + Gemini API backend** inside a single unified container (`Dockerfile` + `render.yaml`) served live at **[https://rescuebyte.onrender.com](https://rescuebyte.onrender.com)**.

- Both frontend routes and `/api/v1/*` API endpoints run over the same origin via Next.js internal rewrites (`BACKEND_INTERNAL_URL=http://127.0.0.1:8000`).
- Adding `GEMINI_API_KEY` in the Render service environment enables cloud Gemini Vision screening alongside deterministic rules and physical volunteer verification.
