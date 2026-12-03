"""Claim, volunteer assignment, arrival, inspection, handover code, delivery, and label routes."""

import json
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthContext,
    get_app_clock,
    get_app_settings,
    get_auth_context,
    get_limiter,
    require_roles_csrf,
    require_verified_org,
)
from app.api.donations import _get_donation_or_404, serialize_donation
from app.clock import Clock
from app.config import Settings
from app.db.models import Claim, Delivery, Inspection, Organization
from app.db.session import get_db
from app.schemas.common import AppError
from app.schemas.donation import (
    AssignVolunteerRequest,
    ClaimRequest,
    DeliveryConfirmRequest,
    DistributionRequest,
    DonationOut,
    HandoverVerifyRequest,
    InspectionRequest,
    LocationPingRequest,
    ReleaseRequest,
)
from app.services.auth_service import RateLimiter
from app.services.claim_service import assign_volunteer, claim_donation, release_claim, run_timeout_sweep
from app.services.event_bus import get_sse_hub
from app.services.handover_service import (
    generate_handover_token,
    record_arrival,
    record_location_ping,
    submit_inspection,
    verify_handover_token,
)
from app.services.media_service import sanitize_and_save_image
from app.services.report_service import confirm_delivery, record_distribution

router = APIRouter(prefix="/donations", tags=["donations"])


def _publish_all(seq_ids: list[int]) -> None:
    hub = get_sse_hub()
    for sid in seq_ids:
        hub.publish_wakeup(sid)


@router.post("/{donation_id}/claim", response_model=DonationOut)
def claim_listing(
    donation_id: int,
    body: ClaimRequest,
    auth: AuthContext = Depends(require_roles_csrf("NGO_COORDINATOR")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> DonationOut:
    require_verified_org(auth)
    now = clock.now()
    run_timeout_sweep(db, now=now, settings=settings)
    donation, _claim, seqs = claim_donation(
        db,
        donation_id=donation_id,
        ngo=auth.organization,
        coordinator=auth.user,
        eta_minutes=body.eta_minutes,
        now=now,
        settings=settings,
    )
    _publish_all(seqs)
    return serialize_donation(db, donation, auth=auth)


@router.post("/{donation_id}/release", response_model=DonationOut)
def release_listing(
    donation_id: int,
    body: ReleaseRequest,
    auth: AuthContext = Depends(require_roles_csrf("NGO_COORDINATOR")),
    db: Session = Depends(get_db),
    clock: Clock = Depends(get_app_clock),
) -> DonationOut:
    require_verified_org(auth)
    donation, seqs = release_claim(
        db,
        donation_id=donation_id,
        ngo_org_id=auth.organization.id,
        coordinator=auth.user,
        reason=body.reason,
        now=clock.now(),
    )
    _publish_all(seqs)
    return serialize_donation(db, donation, auth=auth)


@router.post("/{donation_id}/assign", response_model=DonationOut)
def assign_volunteer_route(
    donation_id: int,
    body: AssignVolunteerRequest,
    auth: AuthContext = Depends(require_roles_csrf("NGO_COORDINATOR")),
    db: Session = Depends(get_db),
    clock: Clock = Depends(get_app_clock),
) -> DonationOut:
    require_verified_org(auth)
    donation, _claim, seqs = assign_volunteer(
        db,
        donation_id=donation_id,
        ngo_org_id=auth.organization.id,
        coordinator=auth.user,
        volunteer_user_id=body.volunteer_user_id,
        now=clock.now(),
    )
    _publish_all(seqs)
    return serialize_donation(db, donation, auth=auth)


@router.post("/{donation_id}/arrive", response_model=DonationOut)
def volunteer_arrive(
    donation_id: int,
    auth: AuthContext = Depends(require_roles_csrf("VOLUNTEER")),
    db: Session = Depends(get_db),
    clock: Clock = Depends(get_app_clock),
) -> DonationOut:
    require_verified_org(auth)
    donation, _claim, seqs = record_arrival(db, donation_id=donation_id, volunteer=auth.user, now=clock.now())
    _publish_all(seqs)
    return serialize_donation(db, donation, auth=auth)


@router.post("/{donation_id}/location")
def volunteer_location(
    donation_id: int,
    body: LocationPingRequest,
    auth: AuthContext = Depends(require_roles_csrf("VOLUNTEER")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> dict[str, object]:
    require_verified_org(auth)
    ping = record_location_ping(
        db,
        donation_id=donation_id,
        volunteer=auth.user,
        latitude=body.latitude,
        longitude=body.longitude,
        consent_granted=body.consent_granted,
        now=clock.now(),
        settings=settings,
    )
    return {"id": ping.id, "recorded_at": ping.recorded_at.isoformat(), "expires_at": ping.expires_at.isoformat()}


@router.post("/{donation_id}/inspection", response_model=DonationOut)
async def submit_inspection_route(
    donation_id: int,
    request: Request,
    payload_json: str | None = Form(default=None),
    evidence_photo: UploadFile | None = File(default=None),
    auth: AuthContext = Depends(require_roles_csrf("VOLUNTEER")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> DonationOut:
    require_verified_org(auth)
    content_type = request.headers.get("content-type", "")
    if "application/json" in content_type:
        raw_body = await request.json()
        parsed = InspectionRequest.model_validate(raw_body)
    elif payload_json is not None:
        parsed = InspectionRequest.model_validate(json.loads(payload_json))
    else:
        raise AppError(status_code=422, code="VALIDATION_ERROR", message="Inspection payload is required.")

    evidence_path: str | None = None
    if evidence_photo is not None:
        raw_bytes = await evidence_photo.read()
        if raw_bytes:
            evidence_path = sanitize_and_save_image(raw_bytes, settings=settings, subdir="inspections")

    donation, _insp, seqs = submit_inspection(
        db,
        donation_id=donation_id,
        volunteer=auth.user,
        visual_ok=parsed.visual_ok,
        odour_ok=parsed.odour_ok,
        packaging_handling_ok=parsed.packaging_handling_ok,
        label_complete_ok=parsed.label_complete_ok,
        temperature_c=parsed.temperature_c,
        temperature_ok=parsed.temperature_ok,
        measured_weight_kg=parsed.measured_weight_kg,
        fit_decision=parsed.fit_decision,
        notes=parsed.notes,
        evidence_photo_path=evidence_path,
        now=clock.now(),
        settings=settings,
    )
    _publish_all(seqs)
    return serialize_donation(db, donation, auth=auth)


@router.post("/{donation_id}/handover/token")
def generate_token_route(
    donation_id: int,
    auth: AuthContext = Depends(require_roles_csrf("DONOR")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> dict[str, object]:
    return generate_handover_token(
        db,
        donation_id=donation_id,
        donor=auth.user,
        donor_org_id=auth.organization.id,
        now=clock.now(),
        settings=settings,
    )


@router.post("/{donation_id}/handover/verify", response_model=DonationOut)
def verify_token_route(
    donation_id: int,
    body: HandoverVerifyRequest,
    auth: AuthContext = Depends(require_roles_csrf("VOLUNTEER")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
    limiter: RateLimiter = Depends(get_limiter),
) -> DonationOut:
    require_verified_org(auth)
    limiter.check(f"verify:{auth.user.id}:{donation_id}", limit=20, window_seconds=60)
    donation, seqs = verify_handover_token(
        db,
        donation_id=donation_id,
        volunteer=auth.user,
        submitted_code=body.code,
        now=clock.now(),
        settings=settings,
    )
    _publish_all(seqs)
    return serialize_donation(db, donation, auth=auth)


@router.post("/{donation_id}/delivery", response_model=DonationOut)
def confirm_delivery_route(
    donation_id: int,
    body: DeliveryConfirmRequest,
    auth: AuthContext = Depends(require_roles_csrf("NGO_COORDINATOR")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> DonationOut:
    require_verified_org(auth)
    donation, _delivery, seqs = confirm_delivery(
        db,
        donation_id=donation_id,
        ngo_org_id=auth.organization.id,
        coordinator=auth.user,
        outcome=body.outcome,
        received_weight_kg=body.received_weight_kg,
        condition_notes=body.condition_notes,
        failure_reason=body.failure_reason,
        now=clock.now(),
        settings=settings,
    )
    _publish_all(seqs)
    return serialize_donation(db, donation, auth=auth)


@router.post("/{donation_id}/distribution", response_model=DonationOut)
def record_distribution_route(
    donation_id: int,
    body: DistributionRequest,
    auth: AuthContext = Depends(require_roles_csrf("NGO_COORDINATOR")),
    db: Session = Depends(get_db),
) -> DonationOut:
    require_verified_org(auth)
    record_distribution(
        db,
        donation_id=donation_id,
        ngo_org_id=auth.organization.id,
        distributed_qty_kg=body.distributed_qty_kg,
        distribution_area=body.distribution_area,
        distributed_at=body.distributed_at,
    )
    donation = _get_donation_or_404(db, donation_id)
    return serialize_donation(db, donation, auth=auth)


@router.get("/{donation_id}/label")
def get_donation_label(
    donation_id: int,
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, object]:
    donation = _get_donation_or_404(db, donation_id)
    claim = db.scalar(select(Claim).where(Claim.donation_id == donation.id).order_by(Claim.id.desc()).limit(1))

    allowed = auth.user.role in ("ADMIN", "DEMO_OPERATOR")
    if auth.user.role == "DONOR" and donation.donor_org_id == auth.organization.id:
        allowed = True
    if auth.user.role in ("NGO_COORDINATOR", "VOLUNTEER") and claim and claim.ngo_org_id == auth.organization.id:
        allowed = True
    if not allowed:
        raise AppError(status_code=403, code="FORBIDDEN_LABEL", message="Not authorized to view this donation label.")

    donor_org = db.get(Organization, donation.donor_org_id)
    ngo_org = db.get(Organization, claim.ngo_org_id) if claim else None
    delivery = db.scalar(select(Delivery).where(Delivery.donation_id == donation.id))
    insp = db.scalar(
        select(Inspection).where(Inspection.donation_id == donation.id).order_by(Inspection.id.desc()).limit(1)
    )
    tz = ZoneInfo(settings.display_timezone)

    return {
        "donation_id": donation.id,
        "disclaimer": "Record aligned with FSSAI surplus food handling concepts. RescueByte does not certify regulatory compliance.",
        "food_name": donation.food_name,
        "diet_type": donation.diet_type,
        "storage_form": donation.storage_form,
        "donor": {
            "name": donor_org.name if donor_org else "",
            "address": donation.pickup_address,
            "fssai_number": donor_org.fssai_number if donor_org else None,
        },
        "distributor": {
            "name": ngo_org.name if ngo_org else None,
            "address": ngo_org.address if ngo_org else None,
            "fssai_number": ngo_org.fssai_number if ngo_org else None,
        },
        "prepared_at_local": donation.prepared_at.astimezone(tz).isoformat(),
        "use_by_at_local": donation.use_by_at.astimezone(tz).isoformat(),
        "original_expiry_at_local": donation.original_expiry_at.astimezone(tz).isoformat() if donation.original_expiry_at else None,
        "batch_number": donation.batch_number,
        "manufacturer": donation.manufacturer,
        "ingredients": donation.ingredients,
        "quantity_donated_kg": donation.weight_kg,
        "declared_temperature_c": donation.temperature_c,
        "inspected_temperature_c": insp.temperature_c if insp else None,
        "distributed_qty_kg": delivery.distributed_qty_kg if delivery else None,
        "distribution_area": delivery.distribution_area if delivery else None,
        "distributed_at_local": delivery.distributed_at.astimezone(tz).isoformat() if (delivery and delivery.distributed_at) else None,
        "timezone": settings.display_timezone,
    }
