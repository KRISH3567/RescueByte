"""Donation serialization, 0%-40% pricing enforcement, listing CRUD, review, and price-flag routes."""

from decimal import Decimal

from fastapi import APIRouter, BackgroundTasks, Depends, File, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import desc, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthContext,
    get_app_clock,
    get_app_settings,
    get_auth_context,
    get_limiter,
    require_login_role_csrf,
    require_roles_csrf,
    require_verified_org,
)
from app.clock import Clock
from app.config import Settings
from app.db.models import (
    AIAnalysis,
    Claim,
    Delivery,
    Donation,
    Inspection,
    MandiPriceCeiling,
    Organization,
    PriceFlag,
    ReviewDecision,
    WalletTransaction,
)
from app.db.session import get_db
from app.schemas.ai import AIAnalysisOut
from app.schemas.common import AppError
from app.schemas.donation import (
    CancelRequest,
    ClaimOut,
    DeliveryOut,
    DonationCreate,
    DonationOut,
    DonationPatch,
    InspectionOut,
    PriceFlagRequest,
    ReviewDecisionOut,
    ReviewRequest,
    _validate_price_bounds,
)
from app.services.ai_provider import AIProviderCoordinator
from app.services.audit_service import append_security_audit
from app.services.auth_service import RateLimiter
from app.services.email_service import dispatch_webhook_alert_sync
from app.services.event_bus import append_notification, get_sse_hub
from app.services.geo_service import find_matching_ngos, haversine_km, ngo_matches_donation
from app.services.media_service import read_upload_bounded, resolve_upload_file, sanitize_and_save_image
from app.services.payment_provider import auto_refund_escrow
from app.services.rules_engine import evaluate_eligibility, validate_donation_facts
from app.services.state_machine import transition_donation

router = APIRouter(prefix="/donations", tags=["donations"])


def get_ai_coordinator(settings: Settings = Depends(get_app_settings)) -> AIProviderCoordinator:
    return AIProviderCoordinator(settings)


def _active_claim_for(db: Session, donation_id: int, auth: AuthContext | None = None) -> Claim | None:
    if auth is not None and auth.user.login_role == "receiver":
        own = db.scalar(
            select(Claim)
            .where(
                Claim.donation_id == donation_id,
                Claim.status == "ACTIVE",
                (Claim.receiver_user_id == auth.user.id) | (Claim.claimed_by_user_id == auth.user.id),
            )
            .order_by(desc(Claim.id))
            .limit(1)
        )
        if own is not None:
            return own
        if auth.user.account_subtype != "individual_buyer":
            org_claim = db.scalar(
                select(Claim)
                .where(
                    Claim.donation_id == donation_id,
                    Claim.status == "ACTIVE",
                    Claim.ngo_org_id == auth.organization.id,
                )
                .order_by(desc(Claim.id))
                .limit(1)
            )
            if org_claim is not None:
                return org_claim
        return None
    return db.scalar(
        select(Claim).where(Claim.donation_id == donation_id, Claim.status == "ACTIVE").order_by(desc(Claim.id)).limit(1)
    )


def _latest_claim_for(db: Session, donation_id: int, auth: AuthContext | None = None) -> Claim | None:
    if auth is not None and auth.user.login_role == "receiver":
        own = db.scalar(
            select(Claim)
            .where(
                Claim.donation_id == donation_id,
                (Claim.receiver_user_id == auth.user.id)
                | (Claim.claimed_by_user_id == auth.user.id)
                | ((Claim.ngo_org_id == auth.organization.id) & (auth.user.account_subtype != "individual_buyer")),
            )
            .order_by(desc(Claim.id))
            .limit(1)
        )
        if own is not None:
            return own
    return db.scalar(select(Claim).where(Claim.donation_id == donation_id).order_by(desc(Claim.id)).limit(1))


def _check_mandi_ceiling(
    db: Session,
    *,
    category: str,
    food_name: str,
    retail_price: Decimal,
    asking_price: Decimal,
) -> None:
    ceilings = db.scalars(
        select(MandiPriceCeiling).where(MandiPriceCeiling.category == category)
    ).all()
    if not ceilings:
        return
    needle = food_name.lower()
    matched = next((c for c in ceilings if c.item_name.lower() in needle or needle in c.item_name.lower()), ceilings[0])
    max_retail = Decimal(matched.max_retail_per_kg_inr)
    if retail_price > max_retail:
        cap = (max_retail * Decimal("0.40")).quantize(Decimal("0.01"))
        if asking_price > cap:
            raise AppError(
                status_code=422,
                code="MANDI_CEILING_EXCEEDED",
                message=f"Asking price Rs {asking_price}/kg exceeds 40% of local Mandi ceiling Rs {max_retail}/kg (max Rs {cap}/kg).",
                field_errors={"asking_price": [f"Cannot exceed Rs {cap}/kg per local Mandi benchmark."]},
            )


def can_view_exact_address(auth: AuthContext, donation: Donation, claim: Claim | None) -> bool:
    if auth.user.role == "ADMIN" or donation.created_by_user_id == auth.user.id:
        return True
    if auth.user.login_role == "donor" and donation.donor_org_id == auth.organization.id:
        return True
    if claim is not None:
        if claim.receiver_user_id == auth.user.id or claim.claimed_by_user_id == auth.user.id:
            return True
        if auth.user.role == "NGO_COORDINATOR" and claim.ngo_org_id == auth.organization.id:
            return True
    return False


def serialize_donation(
    db: Session,
    donation: Donation,
    *,
    auth: AuthContext,
    distance_km: float | None = None,
) -> DonationOut:
    donor_org = db.get(Organization, donation.donor_org_id)
    latest_rev = db.scalar(
        select(ReviewDecision).where(ReviewDecision.donation_id == donation.id).order_by(desc(ReviewDecision.id)).limit(1)
    )
    latest_ai = db.scalar(
        select(AIAnalysis).where(AIAnalysis.donation_id == donation.id).order_by(desc(AIAnalysis.id)).limit(1)
    )
    claim = _active_claim_for(db, donation.id, auth=auth) or _latest_claim_for(db, donation.id, auth=auth)
    latest_insp = db.scalar(
        select(Inspection).where(Inspection.donation_id == donation.id).order_by(desc(Inspection.id)).limit(1)
    )
    delivery = db.scalar(select(Delivery).where(Delivery.donation_id == donation.id).limit(1))

    claim_out = None
    if claim is not None and (
        claim.status == "ACTIVE" or donation.status in ("PICKED_UP", "COMPLETED", "DELIVERY_FAILED", "REJECTED_AT_PICKUP")
    ):
        ngo = db.get(Organization, claim.ngo_org_id)
        tx = db.scalar(
            select(WalletTransaction).where(WalletTransaction.claim_id == claim.id).order_by(desc(WalletTransaction.id)).limit(1)
        )
        claim_out = ClaimOut(
            id=claim.id,
            ngo_org_id=claim.ngo_org_id,
            ngo_name=ngo.name if ngo else "Receiver",
            claimed_by_user_id=claim.claimed_by_user_id,
            receiver_user_id=claim.receiver_user_id,
            claim_intent=claim.claim_intent,
            claimed_qty_kg=claim.claimed_qty_kg,
            is_paid=claim.is_paid,
            unit_price_inr=float(claim.unit_price_inr or 0),
            total_amount_inr=float(claim.total_amount_inr or 0),
            payment_status=claim.payment_status,
            pg_order_id=tx.pg_order_id if tx else None,
            eta_minutes=claim.eta_minutes,
            status=claim.status,
            claimed_at=claim.claimed_at,
            claim_deadline=claim.claim_deadline,
            arrived_at=claim.arrived_at,
            ended_at=claim.ended_at,
            end_reason=claim.end_reason,
        )

    show_address = can_view_exact_address(auth, donation, claim)
    dist = distance_km
    if dist is None and auth.organization.org_type in ("NGO", "RECEIVER"):
        dist = haversine_km(auth.organization.latitude, auth.organization.longitude, donation.pickup_lat, donation.pickup_lng)

    # Privacy/location minimization: mask exact coordinates until active claim or ownership
    out_lat = donation.pickup_lat if show_address else round(donation.pickup_lat, 2)
    out_lng = donation.pickup_lng if show_address else round(donation.pickup_lng, 2)

    return DonationOut(
        id=donation.id,
        donor_org_id=donation.donor_org_id,
        donor_org_name=donor_org.name if donor_org else "Donor",
        created_by_user_id=donation.created_by_user_id,
        status=donation.status,
        version=donation.version,
        food_name=donation.food_name,
        category=donation.category,
        diet_type=donation.diet_type,
        storage_form=donation.storage_form,
        prepared_at=donation.prepared_at,
        use_by_at=donation.use_by_at,
        storage_method=donation.storage_method,
        temperature_c=donation.temperature_c,
        temperature_unknown=donation.temperature_unknown,
        weight_kg=donation.weight_kg,
        remaining_kg=donation.remaining_kg if donation.remaining_kg is not None else donation.weight_kg,
        slot_size_kg=donation.slot_size_kg,
        retail_price=float(donation.retail_price or 0),
        asking_price=float(donation.asking_price or 0),
        ocr_mrp=float(donation.ocr_mrp) if donation.ocr_mrp is not None else None,
        currency=donation.currency,
        visibility=donation.visibility,
        routing_mode=donation.routing_mode,
        auto_free_optin=donation.auto_free_optin,
        decay_stage=donation.decay_stage,
        disposal_route=donation.disposal_route,
        price_flag_count=donation.price_flag_count,
        is_price_flagged=donation.is_price_flagged,
        allergens=donation.allergens,
        ingredients=donation.ingredients,
        manufacturer=donation.manufacturer,
        batch_number=donation.batch_number,
        original_expiry_at=donation.original_expiry_at,
        packaging_condition=donation.packaging_condition,
        pickup_address=donation.pickup_address if show_address else None,
        pickup_area_hint=donation.pickup_area_hint,
        pickup_lat=out_lat,
        pickup_lng=out_lng,
        distance_km=dist,
        pickup_window_start=donation.pickup_window_start,
        pickup_deadline=donation.pickup_deadline,
        has_photo=bool(donation.photo_path),
        no_photo_reason=donation.no_photo_reason,
        facts_locked_at=donation.facts_locked_at,
        submitted_at=donation.submitted_at,
        claimed_at=donation.claimed_at,
        claim_deadline=donation.claim_deadline,
        inspected_at=donation.inspected_at,
        inspection_valid_until=donation.inspection_valid_until,
        picked_up_at=donation.picked_up_at,
        delivered_at=donation.delivered_at,
        created_at=donation.created_at,
        updated_at=donation.updated_at,
        latest_review=(
            ReviewDecisionOut(
                id=latest_rev.id,
                policy_version=latest_rev.policy_version,
                decision=latest_rev.decision,
                rule_ids=latest_rev.rule_ids_json,
                reason=latest_rev.reason,
                reviewer_user_id=latest_rev.reviewer_user_id,
                created_at=latest_rev.created_at,
            )
            if latest_rev
            else None
        ),
        latest_ai_analysis=(
            AIAnalysisOut(
                id=latest_ai.id,
                donation_id=latest_ai.donation_id,
                status=latest_ai.status,  # type: ignore[arg-type]
                provider=latest_ai.provider,
                model=latest_ai.model,
                version=latest_ai.version,
                food_labels=latest_ai.food_labels_json,
                short_description=latest_ai.short_description,
                visible_concern_flags=latest_ai.visible_concern_flags_json,
                requires_human_review=latest_ai.requires_human_review,
                confidence=latest_ai.confidence,
                processing_ms=latest_ai.processing_ms,
                limitations=latest_ai.limitations,
                created_at=latest_ai.created_at,
            )
            if latest_ai
            else None
        ),
        active_claim=claim_out,
        latest_inspection=(
            InspectionOut(
                id=latest_insp.id,
                volunteer_user_id=latest_insp.volunteer_user_id,
                inspector_user_id=latest_insp.inspector_user_id,
                visual_ok=latest_insp.visual_ok,
                odour_ok=latest_insp.odour_ok,
                packaging_handling_ok=latest_insp.packaging_handling_ok,
                label_complete_ok=latest_insp.label_complete_ok,
                temperature_c=latest_insp.temperature_c,
                temperature_ok=latest_insp.temperature_ok,
                measured_weight_kg=latest_insp.measured_weight_kg,
                fit_decision=latest_insp.fit_decision,
                notes=latest_insp.notes,
                has_evidence_photo=bool(latest_insp.evidence_photo_path),
                valid_until=latest_insp.valid_until,
                voided_at=latest_insp.voided_at,
                created_at=latest_insp.created_at,
            )
            if latest_insp
            else None
        ),
        delivery=(
            DeliveryOut(
                id=delivery.id,
                outcome=delivery.outcome,
                received_weight_kg=delivery.received_weight_kg,
                condition_notes=delivery.condition_notes,
                failure_reason=delivery.failure_reason,
                distributed_qty_kg=delivery.distributed_qty_kg,
                distribution_area=delivery.distribution_area,
                distributed_at=delivery.distributed_at,
                created_at=delivery.created_at,
            )
            if delivery
            else None
        ),
    )


def _get_donation_or_404(db: Session, donation_id: int) -> Donation:
    donation = db.get(Donation, donation_id)
    if donation is None:
        raise AppError(status_code=404, code="DONATION_NOT_FOUND", message="Donation not found.")
    return donation


def _assert_can_view_donation(
    db: Session,
    auth: AuthContext,
    donation: Donation,
    settings: Settings,
    clock: Clock,
) -> float | None:
    role = auth.user.role
    if role == "ADMIN" or (role == "DEMO_OPERATOR" and settings.demo_mode):
        return None
    require_verified_org(auth)
    if auth.user.login_role == "donor":
        if donation.donor_org_id != auth.organization.id:
            raise AppError(status_code=403, code="FORBIDDEN_OWNER", message="You can view only your organization's listings.")
        return None
    claim = _active_claim_for(db, donation.id, auth=auth) or _latest_claim_for(db, donation.id, auth=auth)
    if claim is not None and (claim.receiver_user_id == auth.user.id or claim.ngo_org_id == auth.organization.id):
        return haversine_km(auth.organization.latitude, auth.organization.longitude, donation.pickup_lat, donation.pickup_lng)
    if auth.user.account_subtype == "individual_buyer":
        if donation.status == "AVAILABLE" and donation.routing_mode == "walkin_micro" and donation.visibility == "all_buyers":
            return haversine_km(auth.organization.latitude, auth.organization.longitude, donation.pickup_lat, donation.pickup_lng)
        raise AppError(status_code=403, code="FORBIDDEN_LISTING", message="Batch is reserved for verified NGOs.")
    # NGO_COORDINATOR / buy_and_donate
    if donation.status == "AVAILABLE":
        matched, dist = ngo_matches_donation(auth.organization, donation, settings=settings, now_utc=clock.now())
        if matched:
            return dist
    raise AppError(status_code=403, code="FORBIDDEN_LISTING", message="Listing is not visible to your organization.")


@router.post("", response_model=DonationOut, status_code=201)
def create_donation(
    body: DonationCreate,
    auth: AuthContext = Depends(require_roles_csrf("DONOR", "NGO_COORDINATOR", "ADMIN", "DEMO_OPERATOR")),
    db: Session = Depends(get_db),
    clock: Clock = Depends(get_app_clock),
) -> DonationOut:
    require_verified_org(auth)
    _check_mandi_ceiling(
        db,
        category=body.category.strip(),
        food_name=body.food_name.strip(),
        retail_price=body.retail_price,
        asking_price=body.asking_price,
    )
    now = clock.now()
    routing_mode = "walkin_micro" if body.weight_kg < 10.0 else "bulk_ngo"
    effective_visibility = "ngo_only" if (body.weight_kg >= 10.0 and body.visibility == "ngo_only") else body.visibility
    donation = Donation(
        donor_org_id=auth.organization.id,
        created_by_user_id=auth.user.id,
        status="DRAFT",
        version=1,
        food_name=body.food_name.strip(),
        category=body.category.strip(),
        diet_type=body.diet_type,
        storage_form=body.storage_form,
        prepared_at=body.prepared_at,
        use_by_at=body.use_by_at,
        storage_method=body.storage_method,
        temperature_c=None if body.temperature_unknown else body.temperature_c,
        temperature_unknown=body.temperature_unknown,
        weight_kg=body.weight_kg,
        remaining_kg=body.weight_kg,
        slot_size_kg=1.0,
        retail_price=body.retail_price,
        asking_price=body.asking_price,
        ocr_mrp=body.ocr_mrp,
        currency=body.currency,
        visibility=effective_visibility,
        routing_mode=routing_mode,
        auto_free_optin=body.auto_free_optin,
        disposal_route=body.disposal_route,
        allergens=body.allergens.strip(),
        ingredients=body.ingredients.strip() if body.ingredients else None,
        manufacturer=body.manufacturer.strip() if body.manufacturer else None,
        batch_number=body.batch_number.strip() if body.batch_number else None,
        original_expiry_at=body.original_expiry_at,
        packaging_condition=body.packaging_condition.strip(),
        pickup_address=body.pickup_address.strip(),
        pickup_area_hint=body.pickup_area_hint.strip(),
        pickup_lat=body.pickup_lat,
        pickup_lng=body.pickup_lng,
        pickup_window_start=body.pickup_window_start,
        pickup_deadline=body.pickup_deadline,
        no_photo_reason=body.no_photo_reason.strip() if body.no_photo_reason else None,
        created_at=now,
        updated_at=now,
    )
    db.add(donation)
    db.commit()
    db.refresh(donation)
    return serialize_donation(db, donation, auth=auth)


@router.get("", response_model=list[DonationOut])
def list_donations(
    status: str | None = None,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> list[DonationOut]:
    role = auth.user.role
    stmt = select(Donation).order_by(desc(Donation.id))
    if status:
        stmt = stmt.where(Donation.status == status)

    if role == "ADMIN" or (role == "DEMO_OPERATOR" and settings.demo_mode):
        rows = db.scalars(stmt).all()
        return [serialize_donation(db, d, auth=auth) for d in rows]

    require_verified_org(auth)
    if auth.user.login_role == "donor":
        rows = db.scalars(stmt.where(Donation.donor_org_id == auth.organization.id)).all()
        return [serialize_donation(db, d, auth=auth) for d in rows]

    now = clock.now()
    if auth.user.account_subtype == "individual_buyer":
        own_claimed_ids = set(db.scalars(select(Claim.donation_id).where(Claim.receiver_user_id == auth.user.id)).all())
        rows = db.scalars(stmt).all()
        out: list[DonationOut] = []
        for d in rows:
            if d.id in own_claimed_ids or (
                d.status == "AVAILABLE" and d.routing_mode == "walkin_micro" and d.visibility == "all_buyers"
            ):
                out.append(serialize_donation(db, d, auth=auth))
        return out

    # Verified NGO Coordinator / buy_and_donate: nearby AVAILABLE + claimed by own NGO
    own_claimed_ids = set(db.scalars(select(Claim.donation_id).where(Claim.ngo_org_id == auth.organization.id)).all())
    rows = db.scalars(stmt).all()
    results: list[tuple[float, DonationOut]] = []
    for d in rows:
        if d.id in own_claimed_ids:
            dist = haversine_km(auth.organization.latitude, auth.organization.longitude, d.pickup_lat, d.pickup_lng)
            results.append((dist, serialize_donation(db, d, auth=auth, distance_km=dist)))
        elif d.status == "AVAILABLE":
            matched, dist = ngo_matches_donation(auth.organization, d, settings=settings, now_utc=now)
            if matched:
                results.append((dist, serialize_donation(db, d, auth=auth, distance_km=dist)))
    results.sort(key=lambda item: item[0])
    return [item[1] for item in results]


@router.get("/{donation_id}", response_model=DonationOut)
def get_donation(
    donation_id: int,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> DonationOut:
    donation = _get_donation_or_404(db, donation_id)
    dist = _assert_can_view_donation(db, auth, donation, settings, clock)
    return serialize_donation(db, donation, auth=auth, distance_km=dist)


@router.patch("/{donation_id}", response_model=DonationOut)
def patch_donation(
    donation_id: int,
    body: DonationPatch,
    auth: AuthContext = Depends(require_roles_csrf("DONOR", "NGO_COORDINATOR", "ADMIN", "DEMO_OPERATOR")),
    db: Session = Depends(get_db),
    clock: Clock = Depends(get_app_clock),
) -> DonationOut:
    require_verified_org(auth)
    donation = _get_donation_or_404(db, donation_id)
    if donation.created_by_user_id != auth.user.id and donation.donor_org_id != auth.organization.id:
        raise AppError(status_code=403, code="FORBIDDEN_OWNER", message="You can edit only your own listings.")
    if donation.facts_locked_at is not None or donation.status not in ("DRAFT", "PENDING_REVIEW", "AVAILABLE"):
        raise AppError(status_code=409, code="FACTS_LOCKED", message="Listing facts are locked and cannot be edited in this state.")

    now = clock.now()
    updates = body.model_dump(exclude_unset=True)
    new_retail = updates.get("retail_price", donation.retail_price)
    new_asking = updates.get("asking_price", donation.asking_price)
    new_mrp = updates.get("ocr_mrp", donation.ocr_mrp)
    try:
        _validate_price_bounds(Decimal(new_retail), Decimal(new_asking), Decimal(new_mrp) if new_mrp is not None else None)
    except ValueError as exc:
        raise AppError(status_code=422, code="PRICE_CAP_EXCEEDED", message=str(exc)) from exc

    for k, v in updates.items():
        setattr(donation, k, v)
    if "weight_kg" in updates:
        donation.remaining_kg = donation.weight_kg
        donation.routing_mode = "walkin_micro" if donation.weight_kg < 10.0 else "bulk_ngo"
    if donation.temperature_unknown:
        donation.temperature_c = None
    donation.updated_at = now

    if donation.status == "AVAILABLE":
        evt = transition_donation(
            db,
            donation=donation,
            to_status="PENDING_REVIEW",
            actor_user_id=auth.user.id,
            actor_role=auth.user.role,
            action="DONOR_EDITED_FACTS",
            reason="Donor edited facts after approval; sent back to review.",
            now=now,
            target_org_ids=[donation.donor_org_id],
        )
        db.commit()
        get_sse_hub().publish_wakeup(evt.sequence_id)
    else:
        db.commit()

    db.refresh(donation)
    return serialize_donation(db, donation, auth=auth)


@router.post("/{donation_id}/photo", response_model=DonationOut)
async def upload_donation_photo(
    donation_id: int,
    file: UploadFile = File(...),
    auth: AuthContext = Depends(require_roles_csrf("DONOR", "NGO_COORDINATOR", "ADMIN", "DEMO_OPERATOR")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
    limiter: RateLimiter = Depends(get_limiter),
) -> DonationOut:
    require_verified_org(auth)
    limiter.check(f"upload:{auth.user.id}", limit=30, window_seconds=60)
    donation = _get_donation_or_404(db, donation_id)
    if donation.created_by_user_id != auth.user.id and donation.donor_org_id != auth.organization.id:
        raise AppError(status_code=403, code="FORBIDDEN_OWNER", message="Only the listing owner can upload a photo.")
    if donation.facts_locked_at is not None or donation.status not in ("DRAFT", "PENDING_REVIEW", "AVAILABLE"):
        raise AppError(status_code=409, code="FACTS_LOCKED", message="Cannot replace photo after claim.")

    raw_bytes = await read_upload_bounded(file, settings.max_upload_mb * 1024 * 1024)
    rel_path = sanitize_and_save_image(raw_bytes, settings=settings, subdir="donations", db=db)
    now = clock.now()
    donation.photo_path = rel_path
    donation.updated_at = now
    if donation.status == "AVAILABLE":
        evt = transition_donation(
            db,
            donation=donation,
            to_status="PENDING_REVIEW",
            actor_user_id=auth.user.id,
            actor_role=auth.user.role,
            action="DONOR_UPDATED_PHOTO",
            reason="Donor updated photo after approval; sent back to review.",
            now=now,
            target_org_ids=[donation.donor_org_id],
        )
        db.commit()
        get_sse_hub().publish_wakeup(evt.sequence_id)
    else:
        db.commit()
    db.refresh(donation)
    return serialize_donation(db, donation, auth=auth)


@router.get("/{donation_id}/photo")
def get_donation_photo(
    donation_id: int,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
):
    donation = _get_donation_or_404(db, donation_id)
    _assert_can_view_donation(db, auth, donation, settings, clock)
    if not donation.photo_path:
        raise AppError(status_code=404, code="PHOTO_NOT_FOUND", message="No photo attached to this listing.")
    path = resolve_upload_file(donation.photo_path, settings, db=db)
    return FileResponse(path)


@router.post("/{donation_id}/submit", response_model=DonationOut)
async def submit_donation(
    donation_id: int,
    background_tasks: BackgroundTasks,
    auth: AuthContext = Depends(require_roles_csrf("DONOR", "NGO_COORDINATOR", "ADMIN", "DEMO_OPERATOR")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
    limiter: RateLimiter = Depends(get_limiter),
    ai_coord: AIProviderCoordinator = Depends(get_ai_coordinator),
) -> DonationOut:
    require_verified_org(auth)
    limiter.check(f"submit:{auth.user.id}", limit=20, window_seconds=60)
    donation = _get_donation_or_404(db, donation_id)
    if donation.created_by_user_id != auth.user.id and donation.donor_org_id != auth.organization.id:
        raise AppError(status_code=403, code="FORBIDDEN_OWNER", message="Only the listing owner can submit.")
    if donation.status not in ("DRAFT", "PENDING_REVIEW"):
        raise AppError(status_code=409, code="INVALID_STATE_TRANSITION", message=f"Cannot submit listing in {donation.status}.")

    validate_donation_facts(donation)
    now = clock.now()
    donation.submitted_at = donation.submitted_at or now
    events_to_publish: list[int] = []

    if donation.status == "DRAFT":
        evt1 = transition_donation(
            db,
            donation=donation,
            to_status="PENDING_REVIEW",
            actor_user_id=auth.user.id,
            actor_role=auth.user.role,
            action="DONOR_SUBMITTED",
            reason="Donor submitted listing for eligibility and advisory review.",
            now=now,
            target_org_ids=[donation.donor_org_id],
        )
        db.flush()
        events_to_publish.append(evt1.sequence_id)

    photo_file = resolve_upload_file(donation.photo_path, settings, db=db) if donation.photo_path else None
    ai_res = await ai_coord.analyze_photo(
        image_path=photo_file,
        donor_facts={
            "food_name": donation.food_name,
            "category": donation.category,
            "storage_form": donation.storage_form,
            "packaging_condition": donation.packaging_condition,
        },
    )
    ai_row = AIAnalysis(
        donation_id=donation.id,
        status=ai_res.status,
        provider=ai_res.provider,
        model=ai_res.model,
        version=ai_res.version,
        food_labels_json=ai_res.food_labels,
        short_description=ai_res.short_description,
        visible_concern_flags_json=ai_res.visible_concern_flags,
        requires_human_review=ai_res.requires_human_review,
        confidence=ai_res.confidence,
        processing_ms=ai_res.processing_ms,
        limitations=ai_res.limitations,
        created_at=now,
    )
    db.add(ai_row)

    evaluation = evaluate_eligibility(donation, ai_result=ai_res, now=now, settings=settings)
    rev_row = ReviewDecision(
        donation_id=donation.id,
        policy_version=settings.policy_version,
        decision=evaluation.outcome,
        rule_ids_json=evaluation.rule_ids,
        reason=evaluation.reason,
        reviewer_user_id=None,
        created_at=now,
    )
    db.add(rev_row)

    if evaluation.outcome == "AUTO_PASS":
        matched_ngos = find_matching_ngos(
            db,
            lat=donation.pickup_lat,
            lng=donation.pickup_lng,
            radius_km=settings.search_radius_km,
            diet_type=donation.diet_type,
            weight_kg=donation.weight_kg,
            now_utc=now,
            tz_name=settings.display_timezone,
        )
        target_orgs = [donation.donor_org_id] + [ngo.id for ngo, _d in matched_ngos]
        evt2 = transition_donation(
            db,
            donation=donation,
            to_status="AVAILABLE",
            actor_user_id=None,
            actor_role="SYSTEM",
            action="RULES_AUTO_PASS",
            reason=evaluation.reason,
            now=now,
            target_org_ids=target_orgs,
            metadata={"rule_ids": evaluation.rule_ids, "policy_version": settings.policy_version},
        )
        db.flush()
        events_to_publish.append(evt2.sequence_id)
        for ngo, dist in matched_ngos:
            append_notification(
                db,
                organization_id=ngo.id,
                donation_id=donation.id,
                kind="NEW_NEARBY_LISTING",
                title=f"Nearby surplus: {donation.food_name}",
                body=f"{donation.weight_kg} kg ({donation.diet_type}) in {donation.pickup_area_hint}, {dist} km straight-line.",
                created_at=now,
            )
        background_tasks.add_task(
            dispatch_webhook_alert_sync,
            settings=settings,
            title=f"RescueByte Live Batch #{donation.id}: {donation.food_name}",
            body=f"{donation.weight_kg} kg ({donation.diet_type}) · ₹{donation.asking_price}/kg in {donation.pickup_area_hint}. {len(matched_ngos)} NGO(s) within {settings.search_radius_km} km.",
            metadata={"donation_id": donation.id, "matched_ngos": len(matched_ngos)},
        )
    elif evaluation.outcome == "REJECT":
        evt2 = transition_donation(
            db,
            donation=donation,
            to_status="REJECTED",
            actor_user_id=None,
            actor_role="SYSTEM",
            action="RULES_HARD_REJECT",
            reason=evaluation.reason,
            now=now,
            target_org_ids=[donation.donor_org_id],
            metadata={"rule_ids": evaluation.rule_ids, "policy_version": settings.policy_version},
        )
        db.flush()
        events_to_publish.append(evt2.sequence_id)
        append_notification(
            db,
            organization_id=donation.donor_org_id,
            donation_id=donation.id,
            kind="LISTING_REJECTED",
            title=f"Listing rejected: {donation.food_name}",
            body=evaluation.reason,
            created_at=now,
        )
    else:
        append_notification(
            db,
            organization_id=None,
            donation_id=donation.id,
            kind="ADMIN_REVIEW_REQUIRED",
            title=f"Review hold: {donation.food_name}",
            body=evaluation.reason,
            created_at=now,
        )

    db.commit()
    for seq_id in events_to_publish:
        get_sse_hub().publish_wakeup(seq_id)
    db.refresh(donation)
    return serialize_donation(db, donation, auth=auth)


@router.post("/{donation_id}/cancel", response_model=DonationOut)
def cancel_donation(
    donation_id: int,
    body: CancelRequest,
    auth: AuthContext = Depends(require_roles_csrf("DONOR", "NGO_COORDINATOR", "ADMIN", "DEMO_OPERATOR")),
    db: Session = Depends(get_db),
    clock: Clock = Depends(get_app_clock),
) -> DonationOut:
    require_verified_org(auth)
    donation = _get_donation_or_404(db, donation_id)
    if donation.created_by_user_id != auth.user.id and donation.donor_org_id != auth.organization.id:
        raise AppError(status_code=403, code="FORBIDDEN_OWNER", message="Only the listing owner can cancel.")

    now = clock.now()
    claim = _active_claim_for(db, donation.id)
    target_orgs = [donation.donor_org_id]
    if claim is not None:
        target_orgs.append(claim.ngo_org_id)
        auto_refund_escrow(db, donation_id=donation.id, claim_id=claim.id, reason=f"Donor cancelled: {body.reason}", now=now)
        claim.status = "RELEASED"
        claim.ended_at = now
        claim.end_reason = f"Donor cancelled: {body.reason}"

    evt = transition_donation(
        db,
        donation=donation,
        to_status="CANCELLED",
        actor_user_id=auth.user.id,
        actor_role=auth.user.role,
        action="DONOR_CANCELLED",
        reason=body.reason.strip(),
        now=now,
        target_org_ids=target_orgs,
    )
    if claim is not None:
        append_notification(
            db,
            organization_id=claim.ngo_org_id,
            donation_id=donation.id,
            kind="LISTING_CANCELLED",
            title=f"Listing cancelled: {donation.food_name}",
            body=body.reason.strip(),
            created_at=now,
        )
    db.commit()
    get_sse_hub().publish_wakeup(evt.sequence_id)
    db.refresh(donation)
    return serialize_donation(db, donation, auth=auth)


@router.post("/{donation_id}/price-flag")
def flag_listing_price(
    donation_id: int,
    body: PriceFlagRequest,
    auth: AuthContext = Depends(require_login_role_csrf("receiver", "admin")),
    db: Session = Depends(get_db),
    clock: Clock = Depends(get_app_clock),
) -> dict[str, object]:
    donation = _get_donation_or_404(db, donation_id)
    now = clock.now()
    try:
        db.add(
            PriceFlag(
                donation_id=donation.id,
                reporter_user_id=auth.user.id,
                reason=body.reason.strip(),
                created_at=now,
            )
        )
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status_code=409, code="ALREADY_FLAGGED", message="You already flagged this listing's price baseline.") from exc

    donation.price_flag_count += 1
    if donation.price_flag_count >= 3:
        donation.is_price_flagged = True
        append_security_audit(
            db,
            event_type="LISTING_AUTO_HELD_PRICE_FLAG",
            severity="WARN",
            actor_user_id=auth.user.id,
            actor_role=auth.user.login_role,
            target_table="donations",
            target_id=donation.id,
            donation_id=donation.id,
            details={"price_flag_count": donation.price_flag_count, "reason": body.reason.strip()},
            created_at=now,
        )
    db.commit()
    return {
        "ok": True,
        "donation_id": donation.id,
        "price_flag_count": donation.price_flag_count,
        "is_price_flagged": donation.is_price_flagged,
    }


@router.post("/{donation_id}/review", response_model=DonationOut)
def review_donation(
    donation_id: int,
    body: ReviewRequest,
    auth: AuthContext = Depends(require_roles_csrf("ADMIN")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> DonationOut:
    donation = _get_donation_or_404(db, donation_id)
    if donation.status != "PENDING_REVIEW":
        raise AppError(status_code=409, code="NOT_PENDING_REVIEW", message="Only PENDING_REVIEW listings can be reviewed.")

    now = clock.now()
    if body.decision == "APPROVE" and (donation.use_by_at <= now or donation.pickup_deadline <= now):
        raise AppError(status_code=409, code="ALREADY_EXPIRED", message="Cannot approve an already expired listing.")

    target_status = "AVAILABLE" if body.decision == "APPROVE" else "REJECTED"
    dec_label = "ADMIN_APPROVE" if body.decision == "APPROVE" else "ADMIN_REJECT"
    db.add(
        ReviewDecision(
            donation_id=donation.id,
            policy_version=settings.policy_version,
            decision=dec_label,
            rule_ids_json=["ADMIN-OVERRIDE"],
            reason=body.reason.strip(),
            reviewer_user_id=auth.user.id,
            created_at=now,
        )
    )
    matched_ngos = (
        find_matching_ngos(
            db,
            lat=donation.pickup_lat,
            lng=donation.pickup_lng,
            radius_km=settings.search_radius_km,
            diet_type=donation.diet_type,
            weight_kg=donation.weight_kg,
            now_utc=now,
            tz_name=settings.display_timezone,
        )
        if target_status == "AVAILABLE"
        else []
    )
    target_orgs = [donation.donor_org_id] + [ngo.id for ngo, _d in matched_ngos]
    evt = transition_donation(
        db,
        donation=donation,
        to_status=target_status,
        actor_user_id=auth.user.id,
        actor_role=auth.user.role,
        action=dec_label,
        reason=body.reason.strip(),
        now=now,
        target_org_ids=target_orgs,
    )
    append_notification(
        db,
        organization_id=donation.donor_org_id,
        donation_id=donation.id,
        kind="REVIEW_DECISION",
        title=f"Listing {target_status.lower()}: {donation.food_name}",
        body=body.reason.strip(),
        created_at=now,
    )
    for ngo, dist in matched_ngos:
        append_notification(
            db,
            organization_id=ngo.id,
            donation_id=donation.id,
            kind="NEW_NEARBY_LISTING",
            title=f"Nearby surplus: {donation.food_name}",
            body=f"{donation.weight_kg} kg ({donation.diet_type}) in {donation.pickup_area_hint}, {dist} km straight-line.",
            created_at=now,
        )

    db.commit()
    get_sse_hub().publish_wakeup(evt.sequence_id)
    db.refresh(donation)
    return serialize_donation(db, donation, auth=auth)
