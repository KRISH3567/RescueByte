# BUILD_STATUS.md — RescueByte

## Current Status
- **Completed:** Foundation, P0 Core Workflow, P1 Features (Google Gemini Vision AI + Offline Fallback, Leaflet Map, Notification Centre, EOD CSV/Print, Demo/Operational Controls, Camera/Manual QR), **Kessler Darkroom Editorial Redesign** (`#0D0C0A` matte obsidian, `#11100D` surfaces, `#C9A461` brushed bronze, `0px` sharp geometry, self-hosted `Newsreader` + `Source Sans 3` + `IBM Plex Mono`), **Scan Photo / Upload Photo** live attachment workflow, and **Zero Fake Data Default (`DEMO_MODE=false`)**.
- **Public First-Viewport (`y = 0`):** Opening `/` renders the live operational overview (`GET /api/v1/public/overview` when signed out, `/api/v1/donations` when signed in) plus the Scan/Upload Photo workbench immediately without a login blocker.
- **AI Provider:** Google Gemini API (`gemini-3.5-flash-lite`) + honest `FallbackProvider` (`READY_GEMINI` | `FALLBACK` | `ERROR`). AWS Bedrock has been removed cleanly.

## Verification Summary (Current Build)
- **Backend pytest (`backend/tests`):** `164 passed` (includes `test_public_overview_sanitized_and_seed_accounts_only`, concurrency/race checks, Gemini mock failover, and E2E API lifecycle).
- **Frontend checks:** `npm run typecheck`, `npm run lint`, and `npm run build` exited `0` (all 12 routes built cleanly).
- **Playwright E2E (`frontend/tests/e2e/rescue_flow.spec.ts`):** `1 passed (20.9s)` in real `DEMO_MODE=false` mode (testing unauthenticated `/` landing, staging a photo before login, signing in, open-popup checks, multi-viewport `1280×720` / `1440×900` / `768×1024` / `390×844`, failed physical inspection block, and full pass-inspection + handover code + completed delivery + `10.0 kg` report total with zero console/HTTP errors).
- **Live `.env` Gemini UI Verification:** Verified `READY_GEMINI` (`gemini-3.5-flash-lite`) end-to-end through browser upload -> `/donate` -> `/donations/1` (`2968 ms`, `HOLD_REVIEW` `R-AI-CONCERN`, zero console/HTTP errors).

## Local Configuration Notes
- Copy `.env.example` to `.env` and keep `GEMINI_API_KEY` secret (`.env` is gitignored).
- Starter local operator password for provisioned accounts (`donor@saffron.local`, `ngo@asha.local`, `volunteer@asha.local`, `admin@rescuebyte.local`): `RescueByteDemo!2026`.
