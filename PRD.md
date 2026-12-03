# RescueByte: Real-Time Food Rescue Network
## Product Requirements Document

Version: 3.0 (Final — Dual Cloud Vision API Edition)
Status: Build baseline for the local hackathon MVP
Save in project root as: PRD.txt (or PRD.md)

================================================================================
1. WHAT WE ARE BUILDING
================================================================================
RescueByte is a web platform that moves surplus food from hotels, bakeries, restaurants, event venues, and other food businesses to nearby NGOs, orphanages, and community kitchens before the food runs out of time.

Every handover is inspected by a person, recorded, and visible to the people involved as it happens.

Safety Boundary:
A photo cannot show that food is microbiologically safe. AI output is advice only. It never replaces physical inspection, temperature control, food-safety rules, or a human decision. A failed or uncertain safety check blocks pickup and distribution.

================================================================================
2. USERS AND VALUE
================================================================================
- Donor: List surplus quickly and watch collection progress. Cannot approve their own listing or inspect their own food.
- NGO Coordinator: See nearby food, claim it, assign a volunteer, confirm delivery. Cannot skip inspection or handover checks, or act while unverified.
- Volunteer: Follow one clear pickup task, inspect, scan the handover code. Cannot inspect a task not assigned to them or override a failed check.
- Admin: Verify organizations, review held listings, view audit trail and reports. Cannot override without a written reason and audit record.
- Demo Operator: Reset seeded data and move the demo clock. Cannot touch non-demo data.

Authorization is enforced in FastAPI dependencies and the service layer. A hidden button is not authorization.

================================================================================
3. GOALS AND LIMITS
================================================================================
3.1 Goals:
1. Create listings with photos and donor-supplied handling facts.
2. Evaluate food photos using a dual Cloud Vision API (Amazon Bedrock Nova 2 Lite primary + Google Gemini API secondary) with an honest offline fallback.
3. Apply written, deterministic eligibility rules on any CPU-only computer.
4. Match verified NGOs within a configurable radius (default 5 km).
5. Support claim, volunteer assignment, ETA, and automatic timeout.
6. Require a complete physical inspection before pickup.
7. Use a one-time code for pickup and an NGO confirmation for delivery.
8. Push status changes to the right users in real time.
9. Keep an append-only audit trail.
10. Show database-derived metrics and a daily report.
11. Run locally on any standard Windows machine with zero GPU or heavy local ML weights.

3.2 Not in the MVP:
Food-safety certification, shelf-life prediction, heavy local PyTorch/Hugging Face model weights, training ML models on invented synthetic data, payments, real SMS or WhatsApp dispatch, public production deployment, background GPS tracking, microservices, and Kubernetes.

================================================================================
4. BUILD PRIORITY
================================================================================
If time runs short, cut from the bottom. Never cut a P0 item to add a P1 or P2 item.

- P0 (Must work):
  Sign-in and roles, listing, eligibility rules, admin review, radius matching (list view), claim, volunteer assignment, timeout, inspection, pickup code, delivery confirmation, audit trail, live updates, basic metrics, AIProvider interface with offline fallback, tests.

- P1 (Should work):
  Live Dual Cloud Vision API (Amazon Bedrock Nova 2 Lite + Google Gemini API with automatic failover), Leaflet map, notification centre, daily report with CSV and print view, demo clock and reset, camera QR scanning.

- P2 (Only after P0 and P1 pass):
  Simulated volunteer movement, impact charts, Hindi or Punjabi interface, PDF export.

================================================================================
5. CORE JOURNEYS
================================================================================
A. Donor lists food:
1. Donor saves a draft with the facts in FR-02 and a photo.
2. Donor submits it. Status becomes PENDING_REVIEW.
3. Deterministic rules run. Dual Cloud Vision AI analysis runs in the background.
4. If every rule passes and nothing is flagged, the listing becomes AVAILABLE.
5. Otherwise it waits for an admin, or is rejected by a hard rule.
Note: AI can add a review hold. AI can never remove one. If both cloud APIs are unavailable, the rules still decide, and the listing is marked "No AI analysis".

B. NGO claims food:
1. Verified NGOs in range receive a live notification.
2. Coordinator reviews donor facts, AI advisory notes/flags, deadlines, and distance.
3. Coordinator claims with an ETA. Exactly one claim can succeed.
4. Coordinator assigns a volunteer from the same NGO.
5. If the claim deadline passes before inspection, the claim is released.

C. Inspection and pickup:
1. Volunteer marks arrival.
2. Volunteer completes every inspection field and may attach an evidence photo.
3. Any failed mandatory check rejects the listing. A reason is required.
4. On a pass, the donor's screen shows a one-time QR code and a typed backup code.
5. Volunteer scans or types it. Status becomes PICKED_UP.

D. Delivery:
1. NGO coordinator confirms receipt, received weight, and condition.
2. Status becomes COMPLETED and impact is counted once.
3. If the food arrives damaged, late, or unfit, status becomes DELIVERY_FAILED with a reason.
4. NGO records quantity distributed, area, and distribution date.

E. Reporting:
Dashboard and daily report read only from stored records. Running a report twice changes nothing.

================================================================================
6. FUNCTIONAL REQUIREMENTS
================================================================================
FR-01 Sign-in and access:
- Seeded local accounts. Passwords hashed with Argon2 or bcrypt.
- Session in an HttpOnly, SameSite=Lax cookie. CSRF token required on state-changing requests.
- CORS allowlist for http://localhost:3000 with credentials.
- A role switcher is allowed only in demo mode.
- Only organizations with verified_status = VERIFIED can see or claim listings.

FR-02 Listing:
- Food name, category: Required
- Diet type: Required (vegetarian, non-vegetarian, egg, vegan)
- Packaged or prepared: Required
- Preparation or manufacture time: Required
- Last time of consumption (use_by_at): Required, donor-declared
- Storage method: Required
- Temperature in C: Optional. If unknown, donor ticks "unknown" and listing goes to review
- Weight in kg: Required, greater than 0
- Allergens: Required ("unknown" allowed)
- Ingredients, manufacturer, batch, original expiry: Required for packaged food
- Packaging condition: Required
- Pickup address and coordinates: Required, manual entry allowed
- Pickup window start and deadline: Required. Deadline must not be later than use_by_at
- Photo: Required, or a written reason that sends the listing to review

Donor facts and AI suggestions are stored separately. Editing facts after submission sends the listing back to review. Facts are locked once claimed.

FR-03 Dual Cloud Vision AI Analysis (Amazon Bedrock Nova 2 Lite + Google Gemini API):
- A clean AIProvider interface keeps external API code out of business logic.
- No heavy local ML/GPU weights are installed; runs smoothly on any CPU-only laptop.
- Supported Providers (configured via .env):
  1. Primary — Amazon Bedrock (amazon.nova-2-lite-v1:0 / configurable BEDROCK_MODEL_ID):
     Uses boto3 bedrock-runtime converse API with AWS_BEARER_TOKEN_BEDROCK (or standard AWS credentials) and AWS_REGION.
  2. Secondary / Automatic Failover — Google Gemini API (gemini-3.5-flash-lite / configurable GEMINI_MODEL):
     Uses google-genai SDK with GEMINI_API_KEY and structured JSON output.
  3. Final Safety Net — Offline Fallback:
     Returns "No visual analysis performed" without guessing labels or flags.
- Failover Behaviour (AI_PROVIDER=auto):
  Tries Amazon Bedrock Nova 2 Lite first; if unconfigured, rate-limited, or timed out, automatically retries with Google Gemini API; if both fail, returns honest FALLBACK.
- Output Schema (Advisory Only):
  food_labels, short_description, visible_concern_flags, requires_human_review, confidence where meaningful, provider, model, version, processing_ms, limitations.
- Never output safe_to_eat or any approval verdict.
- States: READY_BEDROCK, READY_GEMINI, FALLBACK, ERROR.
- Analysis runs outside the FastAPI request event loop with a strict timeout. A timeout never blocks listing creation.

FR-04 Eligibility rules & ML policy:
- Required field missing or timestamps out of order -> Submission blocked
- use_by_at or pickup deadline already past -> REJECTED
- Temperature unknown -> Admin review
- Cold-stored food above COLD_HOLD_MAX_C -> Admin review
- Hot-held food and no hot-holding policy configured -> Admin review
- No photo -> Admin review
- AI flags a visible concern, low confidence, or mismatch with donor facts -> Admin review
- Time left until pickup deadline below MIN_PICKUP_LEAD_MIN -> Admin review

Every decision stores the rule IDs that fired and the policy version.
ML Policy: No local ML model is trained on synthetic data. The UI honestly displays "ML unavailable: rules-based mode" while structured rescue records build a clean dataset for future validated models.

FR-05 Timeline:
Store prepared_at, use_by_at, pickup_window_start, pickup_deadline, claimed_at, claim_deadline, inspected_at, inspection_valid_until, picked_up_at, delivered_at. Store UTC. Display Asia/Kolkata by default. Label each as donor supplied, system calculated, or demo simulated.

FR-06 Matching and location:
- Haversine distance, shown as "straight-line distance".
- Filter by radius, verification, accepted diet types, capacity, and operating hours. Sort by distance.
- Show NGOs only an approximate area before claim. Show exact address to claiming NGO and assigned volunteer.
- Leaflet with OpenStreetMap tiles and attribution. List view must work if tiles fail to load.
- Location is shared only after consent, only during an active task. Delete location points after LOCATION_RETENTION_HOURS.

FR-07 Claim and timeout:
- Claim with a conditional update (WHERE status = 'AVAILABLE' AND version = ?) and check affected row count.
- Add a unique partial index allowing one active claim per donation. Enable SQLite WAL mode and busy timeout.
- ETA must fall between configured limits, and now + ETA must be before pickup deadline.
- claim_deadline = min(claimed_at + ETA + grace, pickup_deadline).
- Run a timeout sweep on startup and on an interval. Also check deadlines inside each action.
- Run one backend process in the MVP so the sweep is not duplicated.
- Repeated timeouts by one NGO trigger a temporary claim cooldown.

FR-08 Inspection:
- Fields: visual check, odour check, packaging and handling, label complete, temperature (per policy), measured weight, fit decision, notes, optional photo.
- Fit decisions: FIT_TO_EAT or UNFIT_REJECT. Processing routes for other uses are out of MVP scope.
- A fail in any mandatory check forces UNFIT_REJECT.
- A pass is valid for INSPECTION_VALID_MIN, capped at the pickup deadline. After that the listing returns to CLAIMED for reinspection, with a fresh claim deadline.
- The volunteer can still fail the food after passing it, until pickup is verified.

FR-09 Pickup code:
- Generated on request by the donor, only in INSPECTION_PASSED.
- Random, short-lived, single-use, stored as a hash. A new code cancels the old one.
- Bound to donation, claim, and volunteer.
- Lock after TOKEN_MAX_ATTEMPTS wrong entries and rate-limit the endpoint.
- Repeating a successful request returns the same result without a second pickup.

FR-10 Real-time updates:
- Server-Sent Events at GET /api/v1/events. Browser reconnects automatically.
- Each state change writes an event row in the same database transaction.
- Support Last-Event-ID so a reconnecting client receives what it missed.
- Filter events by role and organization on the server. Send no addresses or codes in events.
- Send a heartbeat. Fall back to polling every 15 seconds and show "Reconnecting".
- Countdowns use server timestamps and a server clock offset.
- Local target: another signed-in screen updates within 3 seconds.

FR-11 Notifications:
In-app only. Cover new nearby listing, claim, release, timeout, volunteer assigned, rejection, pickup, delivery, and cancellation.

FR-12 Metrics and reports:
- Rescued weight (Measured): Sum of received kg on COMPLETED donations.
- Estimated servings (Estimate): Rescued kg / KG_PER_SERVING.
- CO2e avoided (Estimate): Rescued kg * CO2E_PER_KG. Hidden until a cited factor is configured.
- Inspection pass rate (Measured): Passed final inspections / all final inspections.
- Rejection rate (Measured): Listings rejected at review or pickup / submitted listings.
- Claim-to-delivery time (Measured): Median of delivered_at - claimed_at.
- Active claims (Live count): Claims currently open.

Daily report: date range, timezone, one row per donation, totals, CSV export, and printable HTML. Escape CSV cells that start with =, +, -, or @.

FR-13 Demo mode:
- Uses a separate database file. A persistent "DEMO DATA" label is visible.
- Seed users for every role, three NGOs inside 5 km, two outside, and at least two completed rescues. All fictional.
- The demo clock runs through an injectable server clock. Disabled outside demo mode.
- Reset requires confirmation.

================================================================================
7. STATE MACHINE
================================================================================
Transitions:
- DRAFT -> PENDING_REVIEW (Donor submits)
- PENDING_REVIEW -> AVAILABLE (Rules pass, or admin approves)
- PENDING_REVIEW -> REJECTED (Hard rule, or admin rejects)
- AVAILABLE -> PENDING_REVIEW (Donor edits facts)
- AVAILABLE -> CLAIMED (NGO claims)
- CLAIMED -> AVAILABLE (Release or timeout, while still eligible)
- CLAIMED -> INSPECTION_PASSED (All checks pass)
- CLAIMED -> REJECTED_AT_PICKUP (Any check fails)
- INSPECTION_PASSED -> CLAIMED (Inspection validity lapses)
- INSPECTION_PASSED -> AVAILABLE (NGO releases; inspection is voided)
- INSPECTION_PASSED -> REJECTED_AT_PICKUP (Volunteer fails food before pickup)
- INSPECTION_PASSED -> PICKED_UP (Valid pickup code)
- PICKED_UP -> COMPLETED (NGO confirms receipt)
- PICKED_UP -> DELIVERY_FAILED (NGO rejects, or use_by_at passes first)
- DRAFT, PENDING_REVIEW, AVAILABLE, CLAIMED, INSPECTION_PASSED -> CANCELLED (Donor cancels with reason)
- DRAFT, PENDING_REVIEW, AVAILABLE, CLAIMED, INSPECTION_PASSED -> EXPIRED (Pickup deadline passes)

Terminal states: COMPLETED, REJECTED, REJECTED_AT_PICKUP, DELIVERY_FAILED, CANCELLED, EXPIRED.

Invariants:
1. One active claim per donation.
2. No pickup without a current passed inspection.
3. No completion without verified pickup and NGO receipt.
4. A pickup code works once.
5. Impact is written once, in the same transaction as completion.
6. Terminal listings never reopen.
7. Only the server clock decides deadlines.
8. Every state change records actor, time, old state, new state, and reason.
9. The frontend is never the source of truth.

================================================================================
8. CONFIGURATION DEFAULTS
================================================================================
Demo placeholders for software behaviour (not food-safety standards). Keep in one versioned config:
- SEARCH_RADIUS_KM = 5
- ETA_MIN_MINUTES / ETA_MAX_MINUTES = 5 / 120
- CLAIM_GRACE_MIN = 10
- MIN_PICKUP_LEAD_MIN = 30
- INSPECTION_VALID_MIN = 20
- TOKEN_TTL_MIN = 10
- TOKEN_MAX_ATTEMPTS = 5
- CLAIM_COOLDOWN = 60 minutes after 2 timeouts in 24 hours
- MAX_UPLOAD_MB = 8 (JPEG, PNG, WebP)
- COLD_HOLD_MAX_C = 7 (to be confirmed against FSSAI Schedule I)
- HOT_HOLD_MIN_C = Unset until a qualified person supplies it
- KG_PER_SERVING = 0.4 (placeholder estimate)
- CO2E_PER_KG = Unset until sourced
- LOCATION_RETENTION_HOURS = 24

================================================================================
9. INDIA REGULATORY ALIGNMENT
================================================================================
Aligned with concepts from FSSAI Food Safety and Standards (Recovery and Distribution of Surplus Food) Regulations, 2019:
- Prepared food labels carry name, source, preparation date, last date of consumption, and veg/non-veg status. Packaged food keeps its original label.
- Donor and distributor keep records: parties' names and addresses, donation date, item, batch, manufacture date, best-before/expiry, quantity donated, temperature, quantity distributed, area, and distribution date.
- Food is not distributed past its shelf life. Unfit food is marked for disposal.
- Add FSSAI registration number fields to organizations and a printable donation label.
- RescueByte must not claim regulatory compliance. Review DPDP Act obligations before collecting real personal data.

================================================================================
10. ARCHITECTURE
================================================================================
- Frontend: Next.js App Router, TypeScript, Tailwind CSS, Lucide, React-Leaflet, Recharts where helpful.
- Backend: Python 3.12, FastAPI, Uvicorn, Pydantic, SQLAlchemy 2.x, Alembic, SQLite for MVP, Pillow, qrcode[pil], boto3 (Amazon Bedrock), google-genai (Google Gemini), pytest, HTTPX.
- Shape: Modular monolith. Domain rules do not depend on HTTP routes or AI providers. Frontend types generated from OpenAPI schema.
- Local network note: Camera scanning and browser location need localhost or HTTPS. Typed backup code and manual address entry must always work. Use localhost consistently. Demo different roles in separate browser profiles.
- AWS path (docs/aws-path.md): Amazon Bedrock (already live in MVP), S3 for uploads, RDS PostgreSQL, ECS Fargate for API, Amplify or ECS for frontend, EventBridge Scheduler or SQS for timeouts, ElastiCache pub/sub for events, Secrets Manager, CloudWatch, Cognito.

================================================================================
11. API (PREFIX /api/v1)
================================================================================
- GET /health, /ready (Public)
- GET /system/model-status (Signed in)
- POST /auth/login, /auth/logout (Public / signed in)
- GET /auth/me (Signed in)
- POST /donations (Donor)
- GET /donations, /donations/{id} (Role-filtered)
- PATCH /donations/{id} (Owner donor)
- POST /donations/{id}/photo (Owner donor)
- POST /donations/{id}/submit, /cancel (Owner donor)
- POST /donations/{id}/review (Admin)
- POST /donations/{id}/claim, /release, /assign (NGO coordinator)
- POST /donations/{id}/arrive, /location, /inspection (Assigned volunteer)
- POST /donations/{id}/handover/token (Owner donor)
- POST /donations/{id}/handover/verify (Assigned volunteer)
- POST /donations/{id}/delivery, /distribution (Claiming NGO coordinator)
- GET /donations/{id}/label (Owner donor, claiming NGO)
- GET /ngos/nearby (Donor, admin)
- GET /events (Signed in)
- GET, PATCH /notifications (Signed in)
- GET, POST, PATCH /admin/users, /admin/organizations (Admin)
- GET /admin/audit (Admin)
- GET /dashboard/summary (Role-filtered)
- GET /reports/eod, /reports/eod.csv (NGO coordinator, admin)
- POST /demo/reset, /demo/clock (Demo mode only)

Errors use one shape: code, message, field_errors, request_id. Invalid state transitions return 409.

================================================================================
12. DATA MODEL
================================================================================
Entities: User, Organization, Location, Donation, ReviewDecision, AIAnalysis, Claim, Inspection, HandoverToken, Delivery, ImpactEvent (unique donation_id), Event (sequence_id), Notification, LocationPing, AuditEvent.
MLPrediction is added only when a validated model exists.

================================================================================
13. SECURITY AND RELIABILITY
================================================================================
- Check file signatures, re-encode every image, strip EXIF data including GPS, and cap pixel dimensions.
- Generated filenames. Uploads stored outside public paths and served only through authorized endpoints.
- Rate limits on login, upload, analysis, and code verification.
- No secrets, stack traces, or local paths in responses.
- Secrets in environment variables. .env.example holds placeholders only.
- Structured logs with request IDs. Health and readiness are separate.
- Documented database backup command.

================================================================================
14. DESIGN DIRECTION
================================================================================
Warm, calm civic technology. Clear and human.
Tokens:
- Canvas: #FAF9F6
- Surface: #FFFFFF
- Text: #1C2420
- Secondary text: #5F6B63
- Forest: #14532D
- Green: #166534
- Amber: #D97706 (fills and icons; check contrast before using for text)
- Error: #B42318
- Border: #E7E5E4

Inter or Plus Jakarta Sans with tabular numerals. Meet WCAG 2.2 AA where practical. Respect reduced motion. Each screen has one primary action and clear empty, loading, error, offline, and permission-denied states. Volunteer screens are designed for a phone first.

Screens: sign-in, overview, donate food, donation detail and timeline, admin review queue, NGO dispatch, volunteer task, inspection, pickup code, delivery confirmation, impact and report, admin and demo controls.

================================================================================
15. ACCEPTANCE CRITERIA
================================================================================
- Invalid submissions show field-level errors.
- AI unavailable or slow never breaks listing creation; failover between Bedrock, Gemini, and offline fallback works cleanly.
- Held listings can be approved or rejected only by an admin.
- Two simultaneous claims give exactly one success.
- Timeout releases only eligible claims, once.
- Unverified NGOs and unassigned volunteers are refused.
- Any failed check blocks pickup.
- Wrong, expired, reused, or locked codes are refused.
- Impact changes only on completion, exactly once.
- A second signed-in screen updates live and recovers missed events after reconnecting.
- Uploaded images carry no EXIF location data.
- Report matches the database for the chosen timezone.
- Backend tests, frontend lint, type check, production build, and end-to-end tests pass.
- Setup works on any clean Windows machine without a GPU.

================================================================================
16. THREE-MINUTE JUDGE DEMO
================================================================================
1. Donor lists food with a photo. Show live Amazon Bedrock Nova 2 Lite / Gemini advisory analysis and its limits.
2. NGO screen updates live. Claim with an ETA.
3. Volunteer fails an inspection. Pickup is blocked.
4. On a second listing, pass inspection, scan the code, confirm delivery.
5. Show metrics updating, the audit trail, and the daily report.

Release Gate: The MVP is done only when all P0 items and their failure paths pass automated tests and a live local run.
