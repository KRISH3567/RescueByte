# BUILD_STATUS.md — RescueByte

## Current Status
- **Completed:** Phase 0 (Reconnaissance), Phase 1 (`PLAN.md`), Phase 2 (Foundation), Phase 3 (P0 Core Workflow), Phase 4 (P1 Dual Cloud Vision AI, Leaflet Map, Notifications, EOD CSV/Print, Demo Controls, Camera/Manual QR), Phase 6 (Quality & Playwright Multi-Viewport QA), Phase 7 (Handoff Docs & Launchers).
- **P2 Status:** Skipped intentionally after P0 + P1 passed so scope stays lean and verified (`simulated volunteer movement`, `impact charts`, `Hindi/Punjabi UI`, `PDF export`).

## Verification Results (Observed After Final Edit)
- **Backend `pytest`:** `163 passed, 1 warning in 29.90s` across:
  - `tests/test_state_machine.py` (145 exhaustive transition & invariant tests)
  - `tests/test_auth_and_access.py` (4 tests)
  - `tests/test_media_security.py` (2 tests: signature/size + EXIF GPS strip)
  - `tests/test_rules_and_ai.py` (4 tests: validation, deterministic rules, admin-only review, mocked Bedrock/Gemini/Fallback failover & timeout)
  - `tests/test_claims_concurrency.py` (3 tests: radius/filters/unverified refusal, concurrent SQLite WAL claims, ETA/timeout/cooldown/expiry)
  - `tests/test_inspection_and_handover.py` (2 tests: unassigned refusal/failed check block, lapsed inspection/token lock/TTL/idempotent verify)
  - `tests/test_delivery_and_reports.py` (1 test: failed delivery zero impact, once-only `ImpactEvent`, `Asia/Kolkata` EOD boundary, CSV formula escaping)
  - `tests/test_sse_and_demo.py` (2 tests: SSE audience filter + `Last-Event-ID` replay, demo guard)
- **OpenAPI Typegen:** `openapi-typescript 7.13.0` -> `frontend/src/lib/api-types.ts` (`105.6ms`)
- **Frontend TypeScript (`tsc --noEmit`):** Exit 0 (0 errors)
- **Frontend ESLint (`npm run lint`):** Exit 0 (0 errors, 0 warnings)
- **Frontend Production Build (`npm run build`):** Exit 0 (`12/12` routes compiled)
- **Playwright E2E (`npm run test:e2e`):** `1 passed (10.3s)` (3 concurrent browser contexts at `1280×720`, `1440×900`, `768×1024`, `390×844`; failed inspection + full rescue through delivery + live SSE + open-popup checks + zero console/HTTP errors + screenshot inspection)

## Live Cloud Vision AI Status
- Implemented `BedrockVisionProvider` (`global.amazon.nova-2-lite-v1:0`), `GeminiVisionProvider` (`gemini-3.5-flash-lite`), and `FallbackProvider` in `backend/app/services/ai_provider.py`.
- Verified live app end-to-end in honest `FALLBACK` mode (`No visual analysis performed`) because `.env` API keys were not provided yet; mocked Bedrock, Gemini, and timeout/failover paths passed in `pytest`.
- To activate live vision AI: copy `.env.example` to `.env`, set `AWS_BEARER_TOKEN_BEDROCK` and/or `GEMINI_API_KEY`, and restart `.\start_backend.ps1`.
