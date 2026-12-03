# PRODUCT.md — RescueByte

## Product Identity
- **Name:** RescueByte (one word, PascalCase everywhere)
- **Category:** Civic real-time surplus food rescue & handover verification network
- **Primary Operators:**
  1. **Donor** (hotel, bakery, restaurant, event venue): lists surplus food with handling facts & photo, generates handover QR/code after inspection pass, tracks live collection status.
  2. **NGO Coordinator** (verified NGO / orphanage / community kitchen): monitors nearby verified listings, claims with ETA, assigns volunteer, confirms delivery & records community distribution.
  3. **Volunteer**: executes mobile-first pickup task, marks arrival, runs mandatory physical inspection checklist, scans or types handover code.
  4. **Admin**: verifies organizations (including FSSAI registration records), reviews held listings with written reasons, audits system trail & daily reports.
  5. **Demo Operator** (demo mode only): advances server clock and resets seeded demo database with explicit confirmation.

## Core Safety & Trust Contract
- **No AI approval:** Visual AI (`AIProvider`: Google Gemini -> Offline Fallback) is strictly advisory. It can trigger an admin hold; it can never mark food safe to eat or approve a listing.
- **No synthetic ML or fake data:** `DEMO_MODE` defaults to `false` with zero fake pre-baked donations. Eligibility uses deterministic Python rules with explicit rule IDs and policy version. UI states `"ML unavailable: rules-based mode"`.
- **Physical inspection gate:** Every pickup requires a passed human inspection (`FIT_TO_EAT` with all mandatory checks passed). Any failure locks out pickup (`REJECTED_AT_PICKUP`).
- **Single-winner claiming & one-time handover:** Optimistic conditional claim + partial unique index + hashed single-use pickup token bound to donation, claim, and volunteer.
- **Honest labeling:** Every metric, timestamp, and forecast is tagged as `Measured`, `Estimate`, `Donor supplied`, `System calculated`, `Model generated`, or `Demo simulated`. Zero regulatory compliance claims.

## Copy Guidelines
- Plain, direct operational English (`Save draft`, `Submit for review`, `Claim with ETA`, `Record failed check`, `Generate pickup code`, `Confirm receipt`).
- Timezone displayed as `Asia/Kolkata (IST)` by default, stored in UTC.
- Distance displayed as `straight-line distance` in `km`.
- **Banned AI Copy:** Never use *"Elevate"*, *"Reimagined"*, *"Curated"*, *"Seamless"*, *"Next-Gen"*, *"Discover the future of"*, *"Unlock"*, *"Supercharge"*, or exclamation-mark cheerleading.

## Data & API Contract Boundary
- Frontend (`http://localhost:3000`) communicates exclusively with FastAPI (`/api/v1/*` at `http://localhost:8000`) via cookie-based sessions (`HttpOnly`, `SameSite=Lax`) + `X-CSRF-Token` header on mutations.
- Frontend TypeScript types are generated directly from FastAPI's `/openapi.json` (`openapi-typescript`).
- Real-time updates arrive over `GET /api/v1/events` (SSE with `Last-Event-ID` replay) and degrade cleanly to 15-second polling with an explicit `Reconnecting` status indicator.
