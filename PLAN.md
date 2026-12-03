# RescueByte Implementation Plan

> **For agentic workers:** Follow `executing-plans` and `test-driven-development` task-by-task. Steps use checkbox (`- [ ]`) syntax. Execute strictly in PRD priority order: **Foundation -> P0 -> P1 -> P2 (if time allows) -> Quality -> Handoff**.

**Goal:** Build RescueByte, a lightweight, CPU-only, locally runnable real-time food rescue network with FastAPI (Python 3.12), SQLite WAL, Dual Cloud Vision API (Amazon Bedrock Nova 2 Lite + Google Gemini failover + honest offline fallback), SSE live updates, and Next.js App Router (TypeScript + Tailwind CSS).

**Architecture:** Modular monolith backend (`backend/app/{api,schemas,db,services,workers}`) where a single `state_machine.py` module owns every donation transition, writing state + `AuditEvent` + SSE `Event` atomically in one SQLite transaction. Frontend (`frontend/src/`) consumes OpenAPI-generated TypeScript types, connects via `HttpOnly` cookie auth + CSRF token, and renders calm civic operational screens (`Plus Jakarta Sans` + `IBM Plex Mono`, `#FAF9F6` canvas, `#14532D` forest accent) with mobile-first volunteer workflows.

**Tech Stack:**
- **Backend:** Python 3.12, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2.x, Alembic, SQLite (WAL + busy_timeout), Argon2 (`argon2-cffi`), Pillow, `qrcode[pil]`, `boto3`, `google-genai`, `pytest`, `httpx`.
- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS v4, `@fontsource/plus-jakarta-sans`, `@fontsource/ibm-plex-mono`, `lucide-react`, `openapi-typescript`, `react-leaflet` + `leaflet` (P1), `recharts` (P2), `@playwright/test`.

**Spec:** [PRD.md](./PRD.md) (Single source of truth)

---

## Global Constraints & Conflict Resolution

1. **Workspace root:** Master Prompt references `D:\RescueByte` *(or active workspace)*. Active workspace is `C:\Users\Asus\Downloads\rescurbite` — all project files live here.
2. **Naming:** Always `RescueByte` (one word, PascalCase). Never `HarvestBridge` or `Rescue Byte`.
3. **PRD vs Master Prompt Reconciliation:**
   - **AI Output Schema:** PRD FR-03 includes optional `confidence` alongside Master Prompt §5 fields (`food_labels`, `short_description`, `visible_concern_flags`, `requires_human_review`, `provider`, `model`, `version`, `status`, `processing_ms`, `limitations`). We include `confidence: float | None = None` and **never** emit `safe_to_eat` or any approval field.
   - **Visual Design vs Generic Palette:** PRD §14 pins `#FAF9F6` / `#FFFFFF` / `#1C2420` / `#5F6B63` / `#14532D` / `#166534` / `#D97706` / `#B42318` / `#E7E5E4` and `Plus Jakarta Sans` with `tabular-nums`. This overrides any generic palette suggestion from `ui-ux-pro-max`. Amber text on light backgrounds uses `#92400E` to preserve WCAG AA `>= 4.5:1` contrast while keeping `#D97706` for fills/icons/borders.
   - **Demo Switcher:** PRD FR-01 allows role switcher **only** when `DEMO_MODE=true`; non-demo mode requires email/password login.
   - **Zero Heavy ML:** Zero PyTorch, Transformers, or local model weights; `C:\` has 5.68 GB free disk, so dependencies must stay lean and pinned.
4. **Invariants:** State transitions only in `state_machine.py`; every state change writes `Donation` + `AuditEvent` + `Event` in one DB transaction; server clock injectable everywhere (`Clock` service); no secrets/stack traces/local paths in API responses; all uploaded images re-encoded with EXIF stripped.

## Review Focus (Failure Modes Pinned by Tests)

1. **Concurrent Claim Race:** Two NGOs calling `POST /donations/{id}/claim` simultaneously against file-backed SQLite WAL — exactly one returns `200`, the other returns `409 Conflict`, and the partial unique index prevents duplicate active claims.
2. **Cross-Timezone EOD Boundary:** Donation completed at `23:30 UTC` (`05:00 IST` next day) must land on the `Asia/Kolkata` report date matching the user's selected `date` and `tz`, never off-by-one UTC day, with CSV cells starting with `=`, `+`, `-`, `@` prefixed by `'`.
3. **Lapsed Inspection & Post-Pass Failure:** If `INSPECTION_VALID_MIN` expires before pickup code verification, the listing returns to `CLAIMED` (not stuck in `INSPECTION_PASSED`); if the volunteer fails food after passing (`INSPECTION_PASSED -> REJECTED_AT_PICKUP`), pickup code generation/verification is immediately blocked (`409`).
4. **EXIF GPS Stripping & Spoofed File Signature:** A JPEG with embedded GPS EXIF tags has all EXIF stripped after Pillow re-encode; a `.jpg` file containing non-image bytes or exceeding `MAX_UPLOAD_MB` is rejected (`422`/`413`) before hitting disk.
5. **AI Hang / Failure & SSE Replay:** If Bedrock hangs past timeout or errors, Gemini failover runs (in `auto` mode), and if both fail, `FALLBACK` returns within budget without failing listing submission; an SSE client reconnecting with `Last-Event-ID` receives missed role-filtered events without leaking addresses or handover codes.

---

## Ponytail Minimal Architecture & Refused Abstractions

### Repository Layout
```text
rescurbite/
├── PRD.md
├── PRODUCT.md
├── DESIGN.md
├── PLAN.md
├── BUILD_STATUS.md
├── .env.example
├── .gitignore
├── start_backend.ps1
├── start_frontend.ps1
├── docs/
│   └── aws-path.md
├── backend/
│   ├── pyproject.toml
│   ├── requirements.txt
│   ├── alembic.ini
│   ├── alembic/
│   │   ├── env.py
│   │   └── versions/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py                  # FastAPI app, CORS, security headers, lifespan timeout worker
│   │   ├── config.py                # Versioned RescueByteSettings (PRD §8 defaults)
│   │   ├── clock.py                 # Injectable SystemClock / DemoClock
│   │   ├── db/
│   │   │   ├── session.py           # SQLAlchemy engine, SQLite WAL + busy_timeout pragma, SessionLocal
│   │   │   ├── models.py            # 15 SQLAlchemy 2.x ORM models + partial unique index
│   │   │   └── seed.py              # Idempotent demo seed + reset + backup helper
│   │   ├── schemas/
│   │   │   ├── common.py            # ErrorResponse, pagination, provenance enums
│   │   │   ├── auth.py              # LoginRequest, UserOut, OrgOut
│   │   │   ├── donation.py          # DonationCreate/Patch/Detail, InspectionIn, DeliveryIn, LabelOut
│   │   │   ├── ai.py                # AIAnalysisOut, ModelStatusOut (never safe_to_eat)
│   │   │   └── reports.py           # DashboardSummaryOut, EODReportOut
│   │   ├── services/
│   │   │   ├── auth_service.py      # Argon2 hashing, signed HttpOnly session cookie, CSRF, rate limit
│   │   │   ├── state_machine.py     # ONLY module allowed to mutate Donation.status + AuditEvent + Event
│   │   │   ├── rules_engine.py      # Deterministic eligibility rules + policy version + rule IDs
│   │   │   ├── ai_provider.py       # AIProvider ABC, BedrockVisionProvider, GeminiVisionProvider, FallbackProvider
│   │   │   ├── geo_service.py       # Haversine straight-line distance, NGO filtering, location retention
│   │   │   ├── media_service.py     # Signature validation, Pillow re-encode, EXIF strip, QR PNG generation
│   │   │   ├── claim_service.py     # Conditional claim update, cooldown tracking, timeout sweep
│   │   │   ├── handover_service.py  # Inspection grading, token generation/hashing/lockout/verify
│   │   │   ├── event_bus.py         # DB Event append, SSE stream with Last-Event-ID & role/org filtering
│   │   │   └── report_service.py    # DB-only summary metrics, EOD report, CSV formula escaping
│   │   ├── workers/
│   │   │   └── timeout_worker.py    # Single-process asyncio background sweep (claims, inspections, expiries, location cleanup)
│   │   └── api/
│   │       ├── deps.py              # get_db, get_current_user, require_role, verify_csrf, rate limiters
│   │       ├── health.py            # /health, /ready, /system/model-status
│   │       ├── auth.py              # /auth/login, /auth/logout, /auth/me
│   │       ├── donations.py         # /donations/* lifecycle endpoints
│   │       ├── ngos.py              # /ngos/nearby
│   │       ├── events.py            # /events (SSE) & /notifications
│   │       ├── admin.py             # /admin/users, /admin/organizations, /admin/audit
│   │       ├── reports.py           # /dashboard/summary, /reports/eod, /reports/eod.csv
│   │       └── demo.py              # /demo/reset, /demo/clock (guarded by DEMO_MODE)
│   └── tests/
│       ├── conftest.py              # File-backed SQLite WAL fixture + injectable TestClock + TestClient
│       ├── test_state_machine.py
│       ├── test_rules_and_ai.py
│       ├── test_auth_and_access.py
│       ├── test_claims_concurrency.py
│       ├── test_inspection_and_handover.py
│       ├── test_delivery_and_reports.py
│       ├── test_sse_and_demo.py
│       └── test_media_security.py
└── frontend/
    ├── package.json
    ├── next.config.ts
    ├── tsconfig.json
    ├── public/
    │   └── images/                  # Bundled fallback/demo food images (no internet required)
    ├── src/
    │   ├── app/
    │   │   ├── layout.tsx           # Plus Jakarta Sans + IBM Plex Mono, ErrorBoundary, AppShell
    │   │   ├── globals.css          # PRD §14 semantic CSS tokens & Tailwind v4 @theme
    │   │   ├── page.tsx             # Role-aware Overview (y=0 utility dashboard)
    │   │   ├── login/page.tsx       # Sign-in + demo quick-role switcher (demo mode only)
    │   │   ├── donate/page.tsx      # Donate Food multi-section verified form
    │   │   ├── donations/[id]/page.tsx # Detail, timeline, inspection, QR code, delivery, printable label
    │   │   ├── review/page.tsx      # Admin Review Queue
    │   │   ├── dispatch/page.tsx    # NGO Dispatch (List + Leaflet Map toggle in P1)
    │   │   ├── volunteer/page.tsx   # Mobile-first Volunteer Task, Inspection & Scanner
    │   │   ├── reports/page.tsx     # Impact Metrics & Daily EOD Report + CSV/Print
    │   │   └── admin/page.tsx       # Organizations, Users, Audit Trail, Demo Clock & Reset
    │   ├── lib/
    │   │   ├── api-types.ts         # Generated via openapi-typescript from FastAPI OpenAPI schema
    │   │   ├── api-client.ts        # Fetch wrapper with credentials, CSRF header, typed errors
    │   │   ├── sse-client.ts        # EventSource wrapper with Last-Event-ID + 15s polling fallback
    │   │   └── format.ts            # Asia/Kolkata IST formatting, straight-line km, provenance labels
    │   └── components/
    │       ├── app-shell.tsx        # Top utility bar, SVG brand mark, DEMO DATA banner, SSE pill
    │       ├── status-badge.tsx     # Semantic status chip + countdown timer
    │       ├── advisory-panel.tsx   # Donor facts vs AI advisory separation (never "safe to eat")
    │       ├── inspection-form.tsx  # Mobile-first 44px+ tap target mandatory inspection form
    │       ├── handover-panel.tsx   # QR display (donor) & QR camera/manual verify (volunteer)
    │       ├── leaflet-map.tsx      # P1 OpenStreetMap Leaflet view with graceful tile fallback
    │       └── error-boundary.tsx
    └── tests/e2e/
        └── rescue_flow.spec.ts      # Playwright E2E: reject flow + full rescue flow + 1280x720 & 390x844 checks
```

### Refused Abstractions (`ponytail`)
- No Repository/DAO wrapper classes over SQLAlchemy `Session` (services query `Session` directly).
- No Redux, Zustand, React Query, or Axios (native `fetch` + minimal React state/context for auth & SSE events).
- No Redis, Celery, or message broker in MVP (SQLite `events` table + `asyncio.Queue` fan-out in single Uvicorn process).
- No local ML pipeline, PyTorch, Hugging Face, or synthetic training scripts.
- No microservices, Docker-only requirement, or custom CSS-in-JS runtime.

---

## Data Model (ER Diagram)

```mermaid
erDiagram
    Organization ||--o{ User : employs
    Organization ||--o{ Donation : "donates or claims"
    Organization ||--o{ Location : operates
    User ||--o{ Donation : creates
    Donation ||--o{ ReviewDecision : "evaluated by"
    Donation ||--o{ AIAnalysis : "advised by"
    Donation ||--o{ Claim : "claimed via"
    Organization ||--o{ Claim : holds
    User ||--o{ Claim : "assigned volunteer"
    Claim ||--o{ Inspection : "verified by"
    Claim ||--o{ HandoverToken : "authorized by"
    Claim ||--o| Delivery : "fulfilled by"
    Donation ||--o| ImpactEvent : "unique donation_id"
    Donation ||--o{ AuditEvent : logs
    Donation ||--o{ LocationPing : tracks
    User ||--o{ Notification : receives
    Event {
        int sequence_id PK
        string event_type
        string target_role
        int target_org_id
        int donation_id
        string payload_json
        datetime created_at
    }
```

### Core Schema Highlights (15 Entities)
1. `organizations`: `id`, `name`, `org_type` (`DONOR` | `NGO` | `PLATFORM`), `verified_status` (`PENDING` | `VERIFIED` | `SUSPENDED`), `fssai_number`, `accepted_diet_types` (JSON), `capacity_kg`, `operating_hours_json`, `address`, `latitude`, `longitude`, `cooldown_until`, `created_at`.
2. `users`: `id`, `organization_id` (FK), `email` (unique), `full_name`, `role` (`DONOR` | `NGO_COORDINATOR` | `VOLUNTEER` | `ADMIN` | `DEMO_OPERATOR`), `password_hash` (Argon2), `is_active`, `created_at`.
3. `locations`: `id`, `organization_id` (FK), `label`, `address`, `area_hint`, `latitude`, `longitude`.
4. `donations`: `id`, `donor_org_id` (FK), `created_by_user_id` (FK), `status`, `version` (int, optimistic lock), `food_name`, `category`, `diet_type`, `storage_form` (`PACKAGED` | `PREPARED`), `prepared_at`, `use_by_at`, `storage_method`, `temperature_c` (nullable), `temperature_unknown` (bool), `weight_kg`, `allergens`, `ingredients`, `manufacturer`, `batch_number`, `original_expiry_at`, `packaging_condition`, `pickup_address`, `pickup_area_hint`, `pickup_lat`, `pickup_lng`, `pickup_window_start`, `pickup_deadline`, `photo_path`, `no_photo_reason`, `facts_locked_at`, `submitted_at`, `claimed_at`, `claim_deadline`, `inspected_at`, `inspection_valid_until`, `picked_up_at`, `delivered_at`, `created_at`, `updated_at`.
5. `review_decisions`: `id`, `donation_id`, `policy_version`, `decision` (`AUTO_PASS` | `HOLD_REVIEW` | `REJECT` | `ADMIN_APPROVE` | `ADMIN_REJECT`), `rule_ids_json`, `reason`, `reviewer_user_id` (nullable), `created_at`.
6. `ai_analyses`: `id`, `donation_id`, `status` (`READY_BEDROCK` | `READY_GEMINI` | `FALLBACK` | `ERROR`), `provider`, `model`, `version`, `food_labels_json`, `short_description`, `visible_concern_flags_json`, `requires_human_review`, `confidence`, `processing_ms`, `limitations`, `created_at`.
7. `claims`: `id`, `donation_id`, `ngo_org_id`, `claimed_by_user_id`, `assigned_volunteer_id` (nullable), `eta_minutes`, `status` (`ACTIVE` | `RELEASED` | `TIMED_OUT` | `COMPLETED` | `FAILED`), `claimed_at`, `claim_deadline`, `arrived_at` (nullable), `ended_at` (nullable), `end_reason`. **Partial unique index:** `CREATE UNIQUE INDEX uq_claims_active_donation ON claims(donation_id) WHERE status = 'ACTIVE'`.
8. `inspections`: `id`, `donation_id`, `claim_id`, `volunteer_user_id`, `visual_ok`, `odour_ok`, `packaging_handling_ok`, `label_complete_ok`, `temperature_c`, `temperature_ok`, `measured_weight_kg`, `fit_decision` (`FIT_TO_EAT` | `UNFIT_REJECT`), `notes`, `evidence_photo_path`, `valid_until`, `created_at`.
9. `handover_tokens`: `id`, `donation_id`, `claim_id`, `volunteer_user_id`, `code_hash` (SHA-256 + salt), `expires_at`, `attempts`, `locked_at`, `used_at`, `superseded_at`, `created_at`.
10. `deliveries`: `id`, `donation_id`, `claim_id`, `confirmed_by_user_id`, `outcome` (`COMPLETED` | `DELIVERY_FAILED`), `received_weight_kg`, `condition_notes`, `failure_reason`, `distributed_qty_kg`, `distribution_area`, `distributed_at`, `created_at`.
11. `impact_events`: `id`, `donation_id` (**UNIQUE**), `ngo_org_id`, `rescued_weight_kg`, `estimated_servings`, `created_at`.
12. `events`: `sequence_id` (autoincrement PK), `event_type`, `donation_id`, `target_roles_json`, `target_org_ids_json`, `payload_json` (sanitized: zero addresses, zero codes), `created_at`.
13. `notifications`: `id`, `user_id`, `organization_id`, `donation_id`, `kind`, `title`, `body`, `read_at`, `created_at`.
14. `location_pings`: `id`, `donation_id`, `claim_id`, `volunteer_user_id`, `latitude`, `longitude`, `consented_at`, `recorded_at`, `expires_at`.
15. `audit_events`: `id`, `donation_id` (nullable), `actor_user_id`, `actor_role`, `action`, `old_state`, `new_state`, `reason`, `metadata_json`, `created_at` (append-only).

---

## State Machine Diagram & Invariants

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> PENDING_REVIEW: Donor submits
    PENDING_REVIEW --> AVAILABLE: Rules pass + no AI hold OR Admin approves
    PENDING_REVIEW --> REJECTED: Hard rule OR Admin rejects
    AVAILABLE --> PENDING_REVIEW: Donor edits facts
    AVAILABLE --> CLAIMED: Verified NGO claims (conditional update)
    CLAIMED --> AVAILABLE: NGO releases OR claim timeout (if eligible)
    CLAIMED --> INSPECTION_PASSED: Assigned volunteer passes all checks
    CLAIMED --> REJECTED_AT_PICKUP: Volunteer fails any check
    INSPECTION_PASSED --> CLAIMED: Inspection validity lapses
    INSPECTION_PASSED --> AVAILABLE: NGO releases (inspection voided)
    INSPECTION_PASSED --> REJECTED_AT_PICKUP: Volunteer fails before pickup
    INSPECTION_PASSED --> PICKED_UP: Valid one-time pickup code verified
    PICKED_UP --> COMPLETED: Claiming NGO confirms receipt (+ImpactEvent)
    PICKED_UP --> DELIVERY_FAILED: NGO rejects OR use_by_at passes
    DRAFT --> CANCELLED
    PENDING_REVIEW --> CANCELLED
    AVAILABLE --> CANCELLED
    CLAIMED --> CANCELLED
    INSPECTION_PASSED --> CANCELLED
    DRAFT --> EXPIRED
    PENDING_REVIEW --> EXPIRED
    AVAILABLE --> EXPIRED
    CLAIMED --> EXPIRED
    INSPECTION_PASSED --> EXPIRED
```

**Terminal States:** `COMPLETED`, `REJECTED`, `REJECTED_AT_PICKUP`, `DELIVERY_FAILED`, `CANCELLED`, `EXPIRED`. Never reopen.
Every transition goes through `state_machine.transition_donation(db, *, donation, to_status, actor, reason, now, ...)` which raises `InvalidTransitionError` (HTTP `409`) for any disallowed `(from_status, to_status)` pair.

---

## Dual Cloud Vision AI Failover Flow

```mermaid
sequenceDiagram
    participant API as FastAPI Route / Task
    participant Coord as AIProviderCoordinator
    participant Bedrock as BedrockVisionProvider
    participant Gemini as GeminiVisionProvider
    participant Fallback as FallbackProvider

    API->>Coord: analyze_photo(image_bytes, donor_facts) [off event loop]
    alt AI_PROVIDER == auto or bedrock
        Coord->>Bedrock: converse(amazon.nova-2-lite-v1:0, timeout=8s)
        alt Bedrock OK & valid JSON (no safe_to_eat)
            Bedrock-->>Coord: READY_BEDROCK
        else Timeout / Error / Unconfigured
            alt AI_PROVIDER == auto
                Coord->>Gemini: generate_content(gemini-3.5-flash-lite, timeout=8s)
                alt Gemini OK & valid JSON
                    Gemini-->>Coord: READY_GEMINI
                else Timeout / Error / Unconfigured
                    Coord->>Fallback: fallback("No visual analysis performed")
                    Fallback-->>Coord: FALLBACK (requires_human_review=True)
                end
            else AI_PROVIDER == bedrock
                Coord->>Fallback: fallback()
            end
        end
    end
    Coord-->>API: AIAnalysisResult -> saved independently of donor facts
```

---

## API Contract (`/api/v1`)

All errors return `{ "code": string, "message": string, "field_errors": Record<string, string[]>, "request_id": string }`.
Invalid state transitions return `409`. Missing/invalid auth returns `401`. Wrong role/unverified org/wrong owner returns `403`. Missing/invalid CSRF on `POST`/`PATCH`/`DELETE` (except `/auth/login`) returns `403`.

| Endpoint | Method | Role / Guard | Purpose |
|---|---|---|---|
| `/health` | GET | Public | Liveness probe (`{"status":"ok"}`) |
| `/ready` | GET | Public | DB `SELECT 1` + uploads dir writable check |
| `/system/model-status` | GET | Signed-in | Active AI provider readiness (`READY_BEDROCK`, `READY_GEMINI`, `FALLBACK`, `ERROR`) + ML status (`rules-based mode`) |
| `/auth/login` | POST | Public (rate-limited) | Verify Argon2 password, set `HttpOnly` `SameSite=Lax` session cookie + `csrf_token` |
| `/auth/logout` | POST | Signed-in + CSRF | Clear session cookie |
| `/auth/me` | GET | Signed-in | Return current user, organization, `verified_status`, CSRF token, `demo_mode`, `server_time_utc` |
| `/donations` | POST | `DONOR` (verified org) + CSRF | Create `DRAFT` listing (validates FR-02 fields) |
| `/donations` | GET | Signed-in | Role-filtered list (Donor: own; NGO: verified + nearby/claimed; Volunteer: assigned; Admin: all). Masks exact address until claimed |
| `/donations/{id}` | GET | Owner/Claiming NGO/Assigned Vol/Admin/Verified nearby NGO | Full allowed view + timeline + AI analysis + inspection + masked/exact address by stage |
| `/donations/{id}` | PATCH | Owner `DONOR` + CSRF | Edit facts in `DRAFT`/`PENDING_REVIEW`/`AVAILABLE`. If `AVAILABLE`, transitions back to `PENDING_REVIEW` and re-runs rules. Locked after claim (`409`) |
| `/donations/{id}/photo` | POST | Owner `DONOR` + CSRF (rate-limited) | Validate signature + size (`<= 8 MB`), re-encode via Pillow stripping EXIF, save UUID filename |
| `/donations/{id}/submit` | POST | Owner `DONOR` + CSRF | Run deterministic rules + trigger background Dual Cloud Vision AI; transition `DRAFT -> PENDING_REVIEW` -> `AVAILABLE` or stay `PENDING_REVIEW` or `REJECTED` |
| `/donations/{id}/cancel` | POST | Owner `DONOR` + CSRF | Cancel with written reason (non-terminal pre-pickup states) |
| `/donations/{id}/review` | POST | `ADMIN` + CSRF | Approve (`AVAILABLE`) or reject (`REJECTED`) held listing with mandatory written reason |
| `/donations/{id}/claim` | POST | Verified `NGO_COORDINATOR` + CSRF | Validate ETA (`5–120m`, `now + ETA < pickup_deadline`), check cooldown, conditional update `WHERE status='AVAILABLE' AND version=?` |
| `/donations/{id}/release` | POST | Claiming `NGO_COORDINATOR` + CSRF | Release `CLAIMED` or `INSPECTION_PASSED` (voids inspection) back to `AVAILABLE` |
| `/donations/{id}/assign` | POST | Claiming `NGO_COORDINATOR` + CSRF | Assign volunteer belonging to the same NGO |
| `/donations/{id}/arrive` | POST | Assigned `VOLUNTEER` + CSRF | Record volunteer arrival timestamp |
| `/donations/{id}/location` | POST | Assigned `VOLUNTEER` + CSRF | Record consented location ping during active task (`expires_at = now + 24h`) |
| `/donations/{id}/inspection` | POST | Assigned `VOLUNTEER` + CSRF | Submit mandatory physical checks + optional evidence photo; `FIT_TO_EAT` -> `INSPECTION_PASSED`, any fail -> `REJECTED_AT_PICKUP` (also allowed from `INSPECTION_PASSED`) |
| `/donations/{id}/handover/token` | POST | Owner `DONOR` + CSRF | In `INSPECTION_PASSED` only: generate 6-char/QR random token, invalidate prior token, store salted hash (`expires_at = now + 10m`) |
| `/donations/{id}/handover/verify` | POST | Assigned `VOLUNTEER` + CSRF (rate-limited) | Verify token; idempotent if already `PICKED_UP` by same claim; lock after `TOKEN_MAX_ATTEMPTS` |
| `/donations/{id}/delivery` | POST | Claiming `NGO_COORDINATOR` + CSRF | Confirm `COMPLETED` (writes `ImpactEvent` once) or `DELIVERY_FAILED` with reason |
| `/donations/{id}/distribution` | POST | Claiming `NGO_COORDINATOR` + CSRF | Record distributed quantity, area, and distribution date |
| `/donations/{id}/label` | GET | Owner `DONOR` or Claiming `NGO_COORDINATOR` | Printable FSSAI-aligned donation & handover record |
| `/ngos/nearby` | GET | `DONOR` or `ADMIN` | Haversine straight-line distance matching with radius/diet/capacity/hours filters |
| `/events` | GET | Signed-in | `text/event-stream` SSE with `Last-Event-ID` replay, 15s heartbeat, server-side role/org filtering, zero addresses/codes |
| `/notifications` | GET/PATCH | Signed-in | List & mark notifications read |
| `/admin/users`, `/admin/organizations` | GET/POST/PATCH | `ADMIN` + CSRF | Manage users & verify/suspend NGOs/donors |
| `/admin/audit` | GET | `ADMIN` | Paginated append-only audit trail |
| `/dashboard/summary` | GET | Signed-in | Role-scoped DB-derived metrics (`Measured` vs `Estimate` labels; CO2e hidden while unset) |
| `/reports/eod`, `/reports/eod.csv` | GET | `NGO_COORDINATOR` or `ADMIN` | Timezone-aware daily report + formula-escaped CSV |
| `/demo/reset`, `/demo/clock` | POST | `DEMO_OPERATOR` or `ADMIN` in `DEMO_MODE=true` + CSRF | Reset demo DB (`confirm=true`) or advance/set injectable demo clock (`403` outside demo mode) |

---

## Frontend Screens (12 PRD §14 Screens)

1. **`/login` — Sign-In:** Email/password form + visible Demo Mode role-quick-select buttons (rendered **only** when backend `demo_mode === true`).
2. **`/` — Overview (`y = 0` Utility):** Immediate role-scoped operational queue + key measured/estimated metrics + `ML unavailable: rules-based mode` and AI provider readiness chip.
3. **`/donate` — Donate Food:** Structured form covering all FR-02 fields (veg/non-veg/egg/vegan, packaged conditional fields, unknown-temp checkbox, manual lat/lng + browser geo button, photo upload or written reason).
4. **`/donations/[id]` — Donation Detail & Timeline:** Time-remaining countdown (IST + server offset), provenance-labeled timeline, separated Donor Facts vs Advisory AI Analysis panel, printable label link (`/label` print view), cancel/edit actions.
5. **`/review` — Admin Review Queue:** Held listings with fired rule IDs (`R-TEMP-UNKNOWN`, `R-AI-FLAG`, etc.), AI advisory notes, approve/reject with mandatory written reason.
6. **`/dispatch` — NGO Dispatch:** Verified nearby listings sorted by straight-line `km` with diet/radius/capacity filters, ETA claim form, volunteer assignment, plus P1 Leaflet OpenStreetMap toggle (falls back cleanly to list view).
7. **`/volunteer` — Volunteer Task (Phone-First `390×844`):** Single active pickup card, `44×44px` tap targets, arrival button, consented live location toggle, link to inspection & scanner.
8. **Inspection Panel (on `/volunteer` & `/donations/[id]`):** Mandatory visual/odour/packaging/label/temperature checks, measured weight, fit decision (`FIT_TO_EAT` / `UNFIT_REJECT`), optional evidence photo.
9. **Pickup Code & Scanner (on `/donations/[id]` & `/volunteer`):** Donor generates/views QR PNG + 6-character backup code with TTL countdown; Volunteer types backup code or uses camera QR scanner (P1, `localhost`/HTTPS).
10. **Delivery Confirmation & Distribution (on `/donations/[id]`):** NGO confirms received weight & condition (`COMPLETED` vs `DELIVERY_FAILED`), then logs distribution qty/area/date.
11. **`/reports` — Impact & Daily Report:** DB-derived KPIs (`Measured` vs `Estimate`), date + timezone (`Asia/Kolkata`) selector, per-donation table, CSV download, print-friendly HTML view.
12. **`/admin` — Admin & Demo Controls:** Organization verification (FSSAI number), user list, filterable audit trail, Demo Operator clock controls & confirmed database reset.

---

## Vertical Slices & Build Sequence

> Strict TDD: For every domain/API task, write the failing `pytest` test first, run it to confirm failure, implement the minimal code (`ponytail`), and rerun until green before committing locally.

### Phase 2 — Foundation (Slice 1)
- [ ] **Task 1: Project Scaffolding & Config**
  - Initialize `.git`, `.gitignore` (ignore `.env`, `*.db*`, `uploads/`, `node_modules/`, `.venv/`), `.env.example` (Bedrock + Gemini placeholders, `DEMO_MODE=true`), `start_backend.ps1`, `start_frontend.ps1`.
  - Create `backend/requirements.txt` (pinned versions, zero PyTorch/Transformers) and `backend/app/config.py` + `backend/app/clock.py`.
  - Write failing unit tests for config defaults and `Clock` injection; pass them.
- [ ] **Task 2: Database Models, Migrations, WAL & Seed**
  - Configure SQLAlchemy 2.x with SQLite `PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;`.
  - Define all 15 ORM models in `backend/app/db/models.py` including partial unique index `uq_claims_active_donation`.
  - Initialize Alembic migration `0001_initial`, verify upgrade against clean file DB.
  - Implement `backend/app/db/seed.py` (5 roles, 3 verified NGOs inside 5 km, 2 NGOs outside 5 km, 1 unverified NGO, donor orgs, >=2 completed rescues with `ImpactEvent`, all fictional).
- [ ] **Task 3: Auth, Sessions, CSRF, Rate Limiting & Health**
  - Implement `auth_service.py` (Argon2 password hashing, signed `HttpOnly` `SameSite=Lax` cookie, CSRF token check, in-memory sliding-window rate limiter).
  - Implement `/health`, `/ready`, `/auth/login`, `/auth/logout`, `/auth/me`.
  - Write failing tests in `test_auth_and_access.py` (login, wrong password, missing CSRF `403`, rate limit `429`, `/ready` `200`).
- [ ] **Task 4: Frontend Shell, Tokens & OpenAPI Typegen**
  - Scaffold Next.js App Router (`frontend/`) with Tailwind CSS v4, `@fontsource/plus-jakarta-sans`, `@fontsource/ibm-plex-mono`, `lucide-react`.
  - Implement `globals.css` tokens (`DESIGN.md`), bespoke SVG RescueByte mark, `AppShell` (`y = 0` utility bar, `DEMO DATA` banner, ErrorBoundary), `/login` page, and `openapi-typescript` script.
  - Commit Foundation slice.

### Phase 3 — P0 Core Workflow (Slices 2–7)
- [ ] **Task 5 (Slice 2): State Machine & Audit Engine**
  - TDD `test_state_machine.py`: verify every allowed transition succeeds and **every** invalid `(from, to)` pair raises `InvalidTransitionError` (`409`), plus invariant checks (terminal never reopens, `AuditEvent` + `Event` written atomically).
- [ ] **Task 6 (Slice 3): Listings, Media Security, Rules Engine & AIProvider Fallback**
  - TDD `test_media_security.py` & `test_rules_and_ai.py`: bad signature rejected, oversized rejected, JPEG EXIF GPS stripped, missing/out-of-order fields blocked, every FR-04 deterministic rule ID tested, `AIProvider` timeout/fallback (`READY_BEDROCK`/`READY_GEMINI`/`FALLBACK` mocked in P0, live integration wired in P1) never emits `safe_to_eat`.
  - Implement `/donations`, `/donations/{id}`, `/donations/{id}/photo`, `/donations/{id}/submit`, `/donations/{id}/cancel`, `/donations/{id}/review`, `/system/model-status`.
  - Build `/donate`, `/review`, and `/donations/[id]` UI.
- [ ] **Task 7 (Slice 4): Radius Matching, Concurrent Claiming & Timeout Worker**
  - TDD `test_claims_concurrency.py`: Haversine inside/outside/boundary 5 km, diet/capacity/hours filters, unverified NGO `403`, two concurrent threads/tasks claiming same `AVAILABLE` listing against file-backed SQLite WAL -> 1 success + 1 `409`, ETA bounds, timeout sweep idempotency, NGO cooldown after 2 timeouts in 24h, expired listing unclaimable.
  - Implement `geo_service.py`, `claim_service.py`, `timeout_worker.py`, `/ngos/nearby`, `/donations/{id}/{claim,release,assign}`.
  - Build `/dispatch` UI (list view with exact address hidden pre-claim).
- [ ] **Task 8 (Slice 5): Volunteer Arrival, Mandatory Inspection & One-Time Handover Code**
  - TDD `test_inspection_and_handover.py`: unassigned volunteer `403`, missing fields `422`, any failed check forces `UNFIT_REJECT` (`REJECTED_AT_PICKUP`), lapsed inspection returns to `CLAIMED`, post-pass fail blocks pickup, wrong/expired/reused/replaced/locked pickup codes refused, repeated valid verify idempotent, QR PNG generated.
  - Implement `handover_service.py`, `/donations/{id}/{arrive,inspection,handover/token,handover/verify}`.
  - Build mobile-first `/volunteer` task + inspection + typed code entry + donor QR display.
- [ ] **Task 9 (Slice 6): Delivery Confirmation, Impact Accounting, Reports & Audit UI**
  - TDD `test_delivery_and_reports.py`: completion requires `PICKED_UP`, `DELIVERY_FAILED` writes zero `ImpactEvent`, double-submit writes `ImpactEvent` once, `/dashboard/summary` matches DB, `/reports/eod` respects `Asia/Kolkata` day boundary, CSV escapes `=`, `+`, `-`, `@`.
  - Implement `report_service.py`, `/donations/{id}/{delivery,distribution,label}`, `/dashboard/summary`, `/reports/eod`, `/reports/eod.csv`, `/admin/*`.
  - Build delivery UI, printable label, `/reports`, and `/admin` views.
- [ ] **Task 10 (Slice 7): SSE Real-Time Event Stream & P0 Browser E2E**
  - TDD `test_sse_and_demo.py`: audience filtering (no addresses/codes in SSE payloads), `Last-Event-ID` replay recovery, demo endpoints `403` when `DEMO_MODE=false`.
  - Implement `event_bus.py`, `/events`, `/notifications`, frontend `sse-client.ts` with 15s polling fallback + `"Reconnecting"` banner.
  - Run Playwright E2E `rescue_flow.spec.ts` covering: (1) rejected inspection path, (2) full rescue through delivery + live SSE update across two browser contexts + metrics update.

### Phase 4 — P1 Features (Slices 8–10)
- [ ] **Task 11 (Slice 8): Live Dual Cloud Vision API (Bedrock Nova 2 Lite + Gemini Failover)**
  - Implement real `BedrockVisionProvider` (`boto3` `bedrock-runtime` `converse` with `amazon.nova-2-lite-v1:0` and `AWS_BEARER_TOKEN_BEDROCK` / IAM credentials) and `GeminiVisionProvider` (`google-genai` structured JSON output, `gemini-3.5-flash-lite`), running off the FastAPI event loop via `asyncio.to_thread` with strict timeout (`8s`).
  - Verify mocked tests for Bedrock success, Gemini failover, and double-fail fallback, plus live verification if `.env` keys are configured (report honestly if keys are absent).
- [ ] **Task 12 (Slice 9): Leaflet Map, Notification Centre, Printable EOD & Camera QR**
  - Add `react-leaflet` OpenStreetMap view on `/dispatch` with OSM attribution and automatic fallback to list view when tiles fail.
  - Add notification centre drawer/popover (`GET`/`PATCH /notifications`), printable HTML daily report view, demo clock/reset controls on `/admin`, and optional camera QR scan (`BarcodeDetector` / `jsqr` with typed backup code always visible).

### Phase 5 — P2 Features (Conditional on P0 + P1 Passing)
- [ ] **Task 13 (Slice 10): P2 Polish (Optional)**
  - Simulated volunteer movement on demo map, Recharts impact trend chart, Hindi/Punjabi UI toggle, PDF report export (print-to-PDF or lightweight generator) — only after all P0 + P1 tests pass.

### Phase 6 & 7 — Quality Gate, Docs & Handoff
- [ ] **Task 14: Security, Accessibility, Unslop/Impeccable/Humanizer & Mechanical Ponytail Audit**
  - Run `impeccable`, `unslop` 9-pass audit, `humanizer` copy check, Playwright visual inspection at `1280×720`, `1440×900`, `768×1024`, `390×844` (including every open modal/select/drawer), `ponytail-audit`.
- [ ] **Task 15: Clean Install Verification, `docs/aws-path.md`, & Final Judge Rehearsal**
  - Verify clean setup from scratch on Windows, run full `pytest`, `tsc`, `eslint`, `next build`, Playwright E2E, update `BUILD_STATUS.md`, and deliver final handoff report.

---

## Test Plan Summary
- **Backend (`pytest`):** 8 dedicated test modules covering every bullet in Master Prompt §8 (state machine matrix, concurrency race against file SQLite WAL, auth/CSRF/RBAC, EXIF strip & media validation, rules & mocked Bedrock/Gemini/Fallback chain, inspection/token lockout, EOD timezone & CSV escaping, SSE replay & demo guard).
- **Frontend (`npm run lint`, `npx tsc --noEmit`, `npm run build`):** Zero errors/warnings.
- **E2E (`npx playwright test`):** Two-profile live SSE rescue flow + failed inspection path + multi-viewport layout & open-popup visual checks.

---

## Key Risks & Mitigations
1. **SQLite concurrency / lock contention:** Mitigated via `WAL` mode, `busy_timeout=5000`, single Uvicorn process, short transactions, conditional `WHERE status='AVAILABLE' AND version=?` updates, and partial unique index.
2. **AWS Bedrock Bearer Token auth edge cases in `boto3`:** Verify installed `boto3`/`botocore` support for `AWS_BEARER_TOKEN_BEDROCK` during Phase 4; support both `AWS_BEARER_TOKEN_BEDROCK` and standard `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` cleanly, with automatic failover to Gemini + Fallback.
3. **C: Drive Space (5.68 GB free):** Pin lightweight packages only (no PyTorch/CUDA/Transformers), use `npm` cache on `D:\DevCaches\npm`, keep `.venv` minimal.
4. **Browser Camera / Geolocation on local dev:** Always serve on `http://localhost:3000` (secure context), and guarantee manual address/coordinates and typed backup code always work.
