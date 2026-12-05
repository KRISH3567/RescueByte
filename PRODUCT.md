# PRODUCT.md — RescueByte v2.0

## Product Identity
- **Name:** RescueByte (one word, PascalCase everywhere)
- **Category:** Hyperlocal surplus food rescue, discounted direct sale (0%–40% cap), and escrow-backed custody platform
- **Locked 2-Login Access Model (Zero Volunteers, Zero Sponsor Login):**
  1. **Donor (`login_role: "donor"`):**
     - `shop_hotel` (verified shop/hotel/bakery/caterer listing up to 40% MRP or ₹0 Free, or individual batches)
     - `home_donor` (home/micro excess)
  2. **Receiver (`login_role: "receiver"`):**
     - `verified_ngo` (verified NGO within 5 km claiming bulk `>= 10 kg` or `ngo_only` batches using NGO's own staff — zero external volunteers)
     - `buy_and_donate` (verified buyer/charity paying via escrow)
     - `individual_buyer` (walk-in local buyer reserving `< 10 kg` micro-slots capped at `<= 3.0 kg/day` and `<= 2 slots/day` IST)
  3. **Admin (`login_role: "admin"`):** Internal console verifying organizations/FSSAI, setting weekly Mandi ceilings, reviewing held/flagged listings, and auditing immutable logs & payouts.
- **Zero-Login Public Surfaces:**
  - Public live ledger preview (`/public/overview`)
  - Stateless Gemini Vision advisory photo check (`/public/photo-check`)
  - Public sponsorship inquiry (`/public/contact` -> `SponsorshipInquiry`, honeypot + IP limit + optional Turnstile)

## Core Safety, Pricing & Escrow Contract
- **Hard 0%–40% Price Cap:** `asking_price` is strictly locked to `₹0` (Free) OR `1%–40%` of verified `retail_price` / `ocr_mrp` and capped against `MandiPriceCeiling` when configured (`0` server-side tolerance above 40%). Free (`₹0`) listings bypass payment gateway completely (`platform_fee = 0`).
- **Smart Weight Routing & Auto-Decay:** `< 10 kg` batches split into 1 kg walk-in/RescuePass slots; `>= 10 kg` batches route to verified NGOs (`< 5 km`). Unclaimed paid batches auto-drop to `<= 25%` at `+45 min` and `₹0 Free` at `T-60 min` before pickup deadline when `auto_free_optin=true`.
- **Direct On-Site 5/5 Audit:** Collecting NGO staff or counter receiver verifies visual, neutral odour, tamper-free seal, label, and numeric probe temperature (`<= 5.0 °C` cold / `>= 60.0 °C` hot). Any failure triggers `REJECTED_AT_PICKUP`, tags `disposal_route` (`gaushala` / `compost` / `disposal`), and triggers automatic escrow refund.
- **Single-Gateway Demo Mode (`PAYMENT_MODE=demo_gateway`):** Swappable `PaymentProvider` adapter supporting server-side order creation, Demo Checkout UI (`"Demo Mode — No Real Charge"`), HMAC-SHA256 webhook verification, escrow hold, automatic refund, and nightly payout batching. Demo simulation endpoints reject `403 Forbidden` whenever `PAYMENT_MODE != "demo_gateway"`.
- **RescuePass Dignity Token:** Verified NGO issues beneficiary QR/PIN (`<= 2 redemptions/day`, single-use HMAC nonce, `<= 150 m` Haversine shop GPS lock).

## Copy Guidelines
- Plain operational English (`Save draft`, `Submit listing`, `Claim with ETA`, `Reserve counter slot`, `Verify 5/5 audit`, `Release payout`, `Issue RescuePass`).
- Timezone displayed in `Asia/Kolkata (IST)`, stored in UTC. Distances shown as `straight-line distance` in `km`.
- **Banned AI Copy:** Never use *"Elevate"*, *"Reimagined"*, *"Curated"*, *"Seamless"*, *"Next-Gen"*, *"Discover the future of"*, *"Unlock"*, *"Supercharge"*.
