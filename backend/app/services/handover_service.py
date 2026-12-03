"""Volunteer arrival, location pings, physical inspection, and one-time handover tokens."""

from datetime import datetime, timedelta
import hashlib
import hmac
import secrets

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db.models import (
    AuditEvent,
    Claim,
    Donation,
    HandoverToken,
    Inspection,
    LocationPing,
    User,
)
from app.schemas.common import AppError
from app.services.claim_service import run_timeout_sweep
from app.services.event_bus import append_event, append_notification
from app.services.media_service import generate_qr_data_url
from app.services.state_machine import transition_donation

TOKEN_CHARSET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def _hash_code(raw_code: str, salt: str) -> str:
    digest = hashlib.sha256(f"{salt}:{raw_code.strip().upper()}".encode("utf-8")).hexdigest()
    return f"{salt}:{digest}"


def _verify_code_hash(stored_hash: str, candidate: str) -> bool:
    if ":" not in stored_hash:
        return False
    salt, expected_digest = stored_hash.split(":", 1)
    actual_digest = hashlib.sha256(f"{salt}:{candidate.strip().upper()}".encode("utf-8")).hexdigest()
    return hmac.compare_digest(expected_digest, actual_digest)


def _require_assigned_active_claim(db: Session, donation_id: int, volunteer: User) -> tuple[Donation, Claim]:
    donation = db.get(Donation, donation_id)
    if donation is None:
        raise AppError(status_code=404, code="DONATION_NOT_FOUND", message="Donation not found.")
    claim = db.scalar(select(Claim).where(Claim.donation_id == donation.id, Claim.status == "ACTIVE"))
    if claim is None or claim.assigned_volunteer_id != volunteer.id:
        raise AppError(
            status_code=403,
            code="FORBIDDEN_VOLUNTEER",
            message="Only the assigned volunteer can perform this action.",
        )
    return donation, claim


def record_arrival(
    db: Session,
    *,
    donation_id: int,
    volunteer: User,
    now: datetime,
) -> tuple[Donation, Claim, list[int]]:
    donation, claim = _require_assigned_active_claim(db, donation_id, volunteer)
    if donation.status not in ("CLAIMED", "INSPECTION_PASSED"):
        raise AppError(status_code=409, code="INVALID_STATE_TRANSITION", message="Cannot mark arrival in this state.")
    claim.arrived_at = claim.arrived_at or now
    db.add(
        AuditEvent(
            donation_id=donation.id,
            actor_user_id=volunteer.id,
            actor_role=volunteer.role,
            action="VOLUNTEER_ARRIVED",
            old_state=donation.status,
            new_state=donation.status,
            reason="Volunteer marked arrival at pickup point.",
            metadata_json={"claim_id": claim.id},
            created_at=now,
        )
    )
    evt = append_event(
        db,
        event_type="VOLUNTEER_ARRIVED",
        donation_id=donation.id,
        target_roles=["DONOR", "NGO_COORDINATOR", "VOLUNTEER", "ADMIN"],
        target_org_ids=[],
        payload={"donation_id": donation.id, "arrived_at": claim.arrived_at.isoformat()},
        created_at=now,
    )
    db.commit()
    db.refresh(donation)
    db.refresh(claim)
    return donation, claim, [evt.sequence_id]


def record_location_ping(
    db: Session,
    *,
    donation_id: int,
    volunteer: User,
    latitude: float,
    longitude: float,
    consent_granted: bool,
    now: datetime,
    settings: Settings,
) -> LocationPing:
    if not consent_granted:
        raise AppError(status_code=403, code="LOCATION_CONSENT_REQUIRED", message="Explicit consent is required to share location.")
    donation, claim = _require_assigned_active_claim(db, donation_id, volunteer)
    if donation.status not in ("CLAIMED", "INSPECTION_PASSED", "PICKED_UP"):
        raise AppError(status_code=409, code="TASK_NOT_ACTIVE", message="Location sharing is allowed only during an active task.")

    ping = LocationPing(
        donation_id=donation.id,
        claim_id=claim.id,
        volunteer_user_id=volunteer.id,
        latitude=latitude,
        longitude=longitude,
        consented_at=now,
        recorded_at=now,
        expires_at=now + timedelta(hours=settings.location_retention_hours),
    )
    db.add(ping)
    db.commit()
    db.refresh(ping)
    return ping


def submit_inspection(
    db: Session,
    *,
    donation_id: int,
    volunteer: User,
    visual_ok: bool,
    odour_ok: bool,
    packaging_handling_ok: bool,
    label_complete_ok: bool,
    temperature_c: float | None,
    temperature_ok: bool,
    measured_weight_kg: float,
    fit_decision: str,
    notes: str,
    evidence_photo_path: str | None,
    now: datetime,
    settings: Settings,
) -> tuple[Donation, Inspection, list[int]]:
    run_timeout_sweep(db, now=now, settings=settings)
    donation, claim = _require_assigned_active_claim(db, donation_id, volunteer)

    if donation.status not in ("CLAIMED", "INSPECTION_PASSED"):
        raise AppError(status_code=409, code="INVALID_STATE_TRANSITION", message=f"Cannot inspect listing in {donation.status}.")

    all_checks_ok = all([visual_ok, odour_ok, packaging_handling_ok, label_complete_ok, temperature_ok])
    if fit_decision == "FIT_TO_EAT" and not all_checks_ok:
        raise AppError(
            status_code=422,
            code="FAILED_CHECK_BLOCKS_PASS",
            message="Any failed mandatory check forces UNFIT_REJECT.",
            field_errors={"fit_decision": ["Cannot pass inspection when a mandatory check failed."]},
        )

    if donation.status == "INSPECTION_PASSED" and fit_decision == "FIT_TO_EAT":
        raise AppError(status_code=409, code="ALREADY_PASSED", message="Inspection already passed; can only fail before pickup.")

    if fit_decision == "UNFIT_REJECT":
        # Void any prior pass on this claim
        prior = db.scalar(
            select(Inspection)
            .where(Inspection.claim_id == claim.id, Inspection.voided_at.is_(None))
            .order_by(Inspection.id.desc())
            .limit(1)
        )
        if prior is not None:
            prior.voided_at = now
        insp = Inspection(
            donation_id=donation.id,
            claim_id=claim.id,
            volunteer_user_id=volunteer.id,
            visual_ok=visual_ok,
            odour_ok=odour_ok,
            packaging_handling_ok=packaging_handling_ok,
            label_complete_ok=label_complete_ok,
            temperature_c=temperature_c,
            temperature_ok=temperature_ok,
            measured_weight_kg=measured_weight_kg,
            fit_decision="UNFIT_REJECT",
            notes=notes.strip(),
            evidence_photo_path=evidence_photo_path,
            valid_until=None,
            created_at=now,
        )
        db.add(insp)
        claim.status = "FAILED"
        claim.ended_at = now
        claim.end_reason = f"Rejected at pickup: {notes.strip()}"
        donation.inspected_at = now
        donation.inspection_valid_until = None
        evt = transition_donation(
            db,
            donation=donation,
            to_status="REJECTED_AT_PICKUP",
            actor_user_id=volunteer.id,
            actor_role=volunteer.role,
            action="INSPECTION_REJECTED",
            reason=notes.strip(),
            now=now,
        )
        append_notification(
            db,
            organization_id=donation.donor_org_id,
            donation_id=donation.id,
            kind="INSPECTION_REJECTED",
            title=f"Pickup blocked: {donation.food_name}",
            body=notes.strip(),
            created_at=now,
        )
        append_notification(
            db,
            organization_id=claim.ngo_org_id,
            donation_id=donation.id,
            kind="INSPECTION_REJECTED",
            title=f"Inspection rejected: {donation.food_name}",
            body=notes.strip(),
            created_at=now,
        )
        db.commit()
        db.refresh(donation)
        db.refresh(insp)
        return donation, insp, [evt.sequence_id]

    # Passed inspection
    valid_until = min(now + timedelta(minutes=settings.inspection_valid_min), donation.pickup_deadline)
    insp = Inspection(
        donation_id=donation.id,
        claim_id=claim.id,
        volunteer_user_id=volunteer.id,
        visual_ok=True,
        odour_ok=True,
        packaging_handling_ok=True,
        label_complete_ok=True,
        temperature_c=temperature_c,
        temperature_ok=True,
        measured_weight_kg=measured_weight_kg,
        fit_decision="FIT_TO_EAT",
        notes=notes.strip(),
        evidence_photo_path=evidence_photo_path,
        valid_until=valid_until,
        created_at=now,
    )
    db.add(insp)
    donation.inspected_at = now
    donation.inspection_valid_until = valid_until
    evt = transition_donation(
        db,
        donation=donation,
        to_status="INSPECTION_PASSED",
        actor_user_id=volunteer.id,
        actor_role=volunteer.role,
        action="INSPECTION_PASSED",
        reason=notes.strip(),
        now=now,
        metadata={"valid_until": valid_until.isoformat(), "measured_weight_kg": measured_weight_kg},
    )
    append_notification(
        db,
        organization_id=donation.donor_org_id,
        donation_id=donation.id,
        kind="INSPECTION_PASSED",
        title=f"Inspection passed: {donation.food_name}",
        body="Generate the one-time pickup code for the volunteer.",
        created_at=now,
    )
    db.commit()
    db.refresh(donation)
    db.refresh(insp)
    return donation, insp, [evt.sequence_id]


def generate_handover_token(
    db: Session,
    *,
    donation_id: int,
    donor: User,
    donor_org_id: int,
    now: datetime,
    settings: Settings,
) -> dict[str, object]:
    run_timeout_sweep(db, now=now, settings=settings)
    donation = db.get(Donation, donation_id)
    if donation is None:
        raise AppError(status_code=404, code="DONATION_NOT_FOUND", message="Donation not found.")
    if donation.donor_org_id != donor_org_id:
        raise AppError(status_code=403, code="FORBIDDEN_OWNER", message="Only the owner donor can generate pickup codes.")
    if donation.status != "INSPECTION_PASSED":
        raise AppError(
            status_code=409,
            code="INSPECTION_REQUIRED",
            message="Pickup code can be generated only while inspection is INSPECTION_PASSED.",
        )

    claim = db.scalar(select(Claim).where(Claim.donation_id == donation.id, Claim.status == "ACTIVE"))
    if claim is None or claim.assigned_volunteer_id is None:
        raise AppError(status_code=409, code="VOLUNTEER_REQUIRED", message="An assigned volunteer is required before handover.")

    # Cancel any prior active tokens for this claim
    prior_tokens = db.scalars(
        select(HandoverToken).where(
            HandoverToken.claim_id == claim.id,
            HandoverToken.used_at.is_(None),
            HandoverToken.superseded_at.is_(None),
        )
    ).all()
    for t in prior_tokens:
        t.superseded_at = now

    raw_code = "".join(secrets.choice(TOKEN_CHARSET) for _ in range(6))
    salt = secrets.token_hex(8)
    expires_at = min(
        now + timedelta(minutes=settings.token_ttl_min),
        donation.inspection_valid_until or (now + timedelta(minutes=settings.token_ttl_min)),
        donation.pickup_deadline,
    )
    token = HandoverToken(
        donation_id=donation.id,
        claim_id=claim.id,
        volunteer_user_id=claim.assigned_volunteer_id,
        code_hash=_hash_code(raw_code, salt),
        expires_at=expires_at,
        attempts=0,
        created_at=now,
    )
    db.add(token)
    db.add(
        AuditEvent(
            donation_id=donation.id,
            actor_user_id=donor.id,
            actor_role=donor.role,
            action="HANDOVER_TOKEN_GENERATED",
            old_state=donation.status,
            new_state=donation.status,
            reason="Generated one-time pickup handover code.",
            metadata_json={"expires_at": expires_at.isoformat()},
            created_at=now,
        )
    )
    db.commit()
    qr_payload = f"RESCUEBYTE:{donation.id}:{raw_code}"
    return {
        "donation_id": donation.id,
        "code": raw_code,
        "qr_payload": qr_payload,
        "qr_data_url": generate_qr_data_url(qr_payload),
        "expires_at": expires_at,
        "volunteer_user_id": claim.assigned_volunteer_id,
    }


def verify_handover_token(
    db: Session,
    *,
    donation_id: int,
    volunteer: User,
    submitted_code: str,
    now: datetime,
    settings: Settings,
) -> tuple[Donation, list[int]]:
    run_timeout_sweep(db, now=now, settings=settings)
    donation = db.get(Donation, donation_id)
    if donation is None:
        raise AppError(status_code=404, code="DONATION_NOT_FOUND", message="Donation not found.")
    claim = db.scalar(select(Claim).where(Claim.donation_id == donation.id, Claim.status == "ACTIVE"))
    if claim is None or claim.assigned_volunteer_id != volunteer.id:
        raise AppError(status_code=403, code="FORBIDDEN_VOLUNTEER", message="Only the assigned volunteer can verify handover.")

    # Extract raw code if QR payload format RESCUEBYTE:<id>:<code> is scanned
    candidate = submitted_code.strip().upper()
    if candidate.startswith("RESCUEBYTE:"):
        parts = candidate.split(":")
        if len(parts) == 3 and parts[1] == str(donation.id):
            candidate = parts[2]
        else:
            raise AppError(status_code=422, code="TOKEN_MISMATCH", message="QR code does not belong to this listing.")

    # Idempotency check (FR-09): repeating a successful request returns same result without second pickup
    if donation.status == "PICKED_UP":
        used_tok = db.scalar(
            select(HandoverToken)
            .where(HandoverToken.claim_id == claim.id, HandoverToken.used_at.is_not(None))
            .order_by(HandoverToken.id.desc())
            .limit(1)
        )
        if used_tok is not None and _verify_code_hash(used_tok.code_hash, candidate):
            return donation, []
        raise AppError(status_code=409, code="ALREADY_PICKED_UP", message="Listing has already been picked up.")

    if donation.status != "INSPECTION_PASSED":
        raise AppError(status_code=409, code="INSPECTION_NOT_PASSED", message="Valid passed inspection is required before pickup.")

    token = db.scalar(
        select(HandoverToken)
        .where(
            HandoverToken.donation_id == donation.id,
            HandoverToken.claim_id == claim.id,
            HandoverToken.superseded_at.is_(None),
        )
        .order_by(HandoverToken.id.desc())
        .limit(1)
    )
    if token is None:
        raise AppError(status_code=404, code="TOKEN_NOT_FOUND", message="No active pickup code generated yet.")
    if token.volunteer_user_id != volunteer.id:
        raise AppError(status_code=403, code="TOKEN_WRONG_VOLUNTEER", message="Code is bound to a different volunteer.")
    if token.used_at is not None:
        raise AppError(status_code=409, code="TOKEN_ALREADY_USED", message="Pickup code has already been used.")
    if token.locked_at is not None:
        raise AppError(status_code=423, code="TOKEN_LOCKED", message="Pickup code locked after too many wrong attempts.")
    if token.expires_at <= now:
        raise AppError(status_code=410, code="TOKEN_EXPIRED", message="Pickup code has expired; ask donor for a new one.")

    if not _verify_code_hash(token.code_hash, candidate):
        token.attempts += 1
        if token.attempts >= settings.token_max_attempts:
            token.locked_at = now
        db.commit()
        if token.locked_at is not None:
            raise AppError(status_code=423, code="TOKEN_LOCKED", message="Pickup code locked after too many wrong attempts.")
        raise AppError(
            status_code=422,
            code="TOKEN_INVALID",
            message=f"Invalid pickup code ({settings.token_max_attempts - token.attempts} attempts remaining).",
        )

    token.used_at = now
    donation.picked_up_at = now
    evt = transition_donation(
        db,
        donation=donation,
        to_status="PICKED_UP",
        actor_user_id=volunteer.id,
        actor_role=volunteer.role,
        action="HANDOVER_VERIFIED",
        reason="One-time pickup code verified by assigned volunteer.",
        now=now,
    )
    append_notification(
        db,
        organization_id=donation.donor_org_id,
        donation_id=donation.id,
        kind="PICKED_UP",
        title=f"Picked up: {donation.food_name}",
        body="Volunteer verified handover code and departed.",
        created_at=now,
    )
    append_notification(
        db,
        organization_id=claim.ngo_org_id,
        donation_id=donation.id,
        kind="PICKED_UP",
        title=f"In transit: {donation.food_name}",
        body="Volunteer picked up food; confirm receipt on arrival.",
        created_at=now,
    )
    db.commit()
    db.refresh(donation)
    return donation, [evt.sequence_id]
