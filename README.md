# RescueByte — Real-Time Food Rescue Network

RescueByte moves surplus food from hotels, bakeries, restaurants, and event venues to nearby verified NGOs, orphanages, and community kitchens before food runs out of time.

- **AI Boundary:** Visual AI (`Amazon Bedrock Nova 2 Lite` primary -> `Google Gemini` failover -> `Fallback`) is advisory only. It can trigger an admin hold; it never certifies food as safe to eat or skips mandatory physical inspection.
- **Rules Engine:** Eligibility rules, temperature limits, Haversine 5 km straight-line matching, ETA timeouts, and single-use pickup codes run deterministically on any standard CPU-only Windows laptop (`ML unavailable: rules-based mode`).

## Quick Start (Windows PowerShell)

### 1. Configure Environment
```powershell
Copy-Item .env.example .env
```
Edit `.env` if you want live Dual Cloud Vision AI (leave blank for honest `FALLBACK` mode):
- `AI_PROVIDER=auto`
- `AWS_REGION=us-east-1`
- `BEDROCK_MODEL_ID=global.amazon.nova-2-lite-v1:0`
- `AWS_BEARER_TOKEN_BEDROCK=<your-bedrock-api-key>`
- `GEMINI_MODEL=gemini-3.5-flash-lite`
- `GEMINI_API_KEY=<your-gemini-api-key>`

### 2. Start Backend (`http://localhost:8000`)
```powershell
.\start_backend.ps1
```
API docs: `http://localhost:8000/docs`

### 3. Start Frontend (`http://localhost:3000`)
In a second PowerShell terminal:
```powershell
.\start_frontend.ps1
```

## Seeded Demo Accounts (`DEMO_MODE=true`)
Password for all seeded demo accounts: `RescueByteDemo!2026` (or use the Demo Mode Role Switcher on `/login`):
- **Donor:** `donor@saffron.local` (Saffron Hearth Bakery)
- **NGO Coordinator:** `ngo@asha.local` (Asha Community Kitchen)
- **Volunteer:** `volunteer@asha.local` (Vikram Singh)
- **Admin:** `admin@rescuebyte.local`
- **Demo Operator:** `demo@rescuebyte.local`
- **Unverified NGO (for refusal demo):** `pending.ngo@greenleaf.local`

## Automated Tests
Backend (`pytest`):
```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```
Frontend (`typecheck`, `lint`, `build`, Playwright E2E):
```powershell
cd frontend
npm run typecheck
npm run lint
npm run build
$env:PLAYWRIGHT_BROWSERS_PATH="D:\DevCaches\playwright"
npm run test:e2e
```
