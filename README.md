# RescueByte — Don't Waste Food: Google Gemini AI Verification & Fair-Price 5 km Rescue

**Live Website:** [https://rescuebyte.onrender.com](https://rescuebyte.onrender.com)  
**AI Engine First:** Powered live by **Google Gemini Vision** (`google-genai`, `gemini-3.5-flash-lite`) inside Python 3.12 + FastAPI

---

## Topic & What RescueByte Is About

- **Topic:** *Don't waste safe food — sell surplus at a low fair price or donate free to NGOs who feed children.*
- **What It Is About:** RescueByte is a food rescue and fair-price logistics platform that connects **small food retailers** (shops, bakeries, hotels, markets, caterers) with **verified NGOs within 5 km** and **local volunteers**. Before any food moves, **Google Gemini AI checks food safety first**.

---

## Problem Statement (Problems Faced by Users Today)

1. **Financial Loss for Small Retailers & Kitchens:** Bakeries, grocery shops, markets, and hotels throw away unsold edible food every night — causing **100% financial loss** when free donation every day isn't affordable.
2. **Tight Charity Budgets for NGOs:** Shelters and child feeding programs pay high retail food prices, limiting how many children they can feed each day.
3. **Slow Trust & Safety Checks:** Manually checking food freshness across many small vendors takes time, while unsafe or spoiled batches risk health if unscreened.
4. **Preventable Food Waste:** Fresh, edible meals end up in landfills while nearby communities within 5 km go hungry.

---

## 1. Google Gemini AI — Shown First & Built Into the Business Model

Before any transaction or pickup happens, **Google Gemini Vision** inspects the food photo **first**:

1. **Instant Safety Check First (`POST /api/v1/public/photo-check`):**
   - Anyone (shop owner, caterer, or volunteer) takes or uploads a food photo with **zero login or verification required**.
   - Pressing **`Enter · Analyze Photo & Get Report`** strips hidden GPS/EXIF metadata (`exif_stripped: true`) and sends the image to **Google Gemini (`gemini-3.5-flash-lite`)**.
   - Visitors immediately receive a full report covering **Edible check**, **Photo visual summary**, **Items spotted**, **Defects found**, and **Effects & safety notes**.
   - **Gated Donate / Sell Unlock:** Only after Gemini Vision returns `PASSED` (fresh food, no defects) does RescueByte offer the choice to continue to **Donate Free / Low-Cost Fair-Price Sell**; spoiled or damaged items (`NOT PASSED`, such as discolored or rotten produce) are blocked before reaching an NGO.
2. **Why Gemini Makes Both Charity & Business Work:**
   - **Trust for NGO Buyers:** NGOs can safely buy or claim surplus food because Gemini AI pre-screens freshness first, followed by a mandatory **5-point physical volunteer audit**.
   - **Speed for Small Retailers:** Shopkeepers and hotel kitchens get verified in seconds instead of waiting for manual inspections.

*(Runs via `AIProviderCoordinator` in [`backend/app/services/ai_provider.py`](backend/app/services/ai_provider.py) with structured JSON verification in [`backend/app/api/donations.py`](backend/app/api/donations.py) and automatic offline fallback.)*

---

## 2. How to Use RescueByte (Humanitarian + Business Model)

### How It Can Be Used (3 Simple Steps)
1. **01 · Photo Verification (Gemini AI Report First):** Upload or snap a surplus food photo, click **Enter · Analyze Photo & Get Report**, read the full edibility/defect/safety report, and—once it **passes**—choose **Yes, Continue to Donate / Sell** (list **free ₹0** or set a dynamic weight-based fair price).
2. **02 · Verify with Volunteer (5-Point Check & OTP):** A nearby NGO within **5 km** claims or negotiates the batch, and a local volunteer verifies odour, seal, packaging, label, and temperature plus single-use OTP handover.
3. **03 · Delivered to Needed Children & Shelters:** Safe, fresh meals reach local children and community shelters inside **5 km** fast.

### Humanitarian Impact & Business Model (How It Helps Everyone)

RescueByte brings together **humanitarian relief** and a **sustainable small-business model** in simple steps:
- **Dynamic Weight-Based Fair Pricing:** Weight (`kg`) and storage form automatically calculate a fair-price band (`NGO Budget Rate`, `Balanced Fair Price`, and `Seller Recovery Max`) so pricing stays fair for both sides.
- **Direct NGO–Seller Negotiation or Free Donation:** Retailers decide whether to donate free or recover ingredients cost; NGOs can accept, propose a lower budget offer, or contact the seller directly.

| Who Uses RescueByte | Problem Today | How RescueByte Helps Simply |
|---|---|---|
| **Small Retailers, Bakeries, Shops & Hotels** | Unsold food at closing time goes straight into the bin — a total financial loss when free charity isn't affordable every day. | Recover **35–45% of food cost** by selling fresh, Gemini-vetted excess at a low fair price (or donate free whenever able). |
| **Verified NGOs & Shelters (within 5 km)** | Buying daily ingredients at retail prices stretches shelter budgets thin and limits how many kids they can feed. | Buy or claim safe, Gemini-screened, 5-point inspected meals **3× cheaper** within 5 km — feeding more children on the same budget. |
| **Local Volunteers** | Want a trustworthy, organized way to fight hunger without wasted trips. | Receive nearby pickup alerts (`≤ 5 km`), run a quick 5-point hygiene & temperature check, and confirm safe custody via 1-time OTP. |
| **Children & People in Need (Humanitarian Goal)** | High meal prices keep fresh, wholesome food out of reach. | Receive safe, wholesome, free or subsidized daily meals cleanly delivered in the same neighborhood. |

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
