"""Direct on-site 5/5 audit (<=5.0C cold / >=60.0C hot), auto-refund on fail, and one-time OTP custody."""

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
    User,
)
from app.schemas.common import AppError
from app.services.audit_service import append_security_audit
from app.services.claim_service import run_timeout_sweep
from app.services.event_bus import append_event, append_notification
from app.services.media_service import generate_qr_data_url
from app.services.payment_provider import auto_refund_escrow, release_escrow_for_claim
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


def _require_claiming_receiver_or_ngo(db: Session, donation_id: int, actor: User) -> tuple[Donation, Claim]:
    from sqlalchemy import or_

    donation = db.get(Donation, donation_id)
    if donation is None:
        raise AppError(status_code=404, code="DONATION_NOT_FOUND", message="Donation not found.")
    filters = [
        Claim.receiver_user_id == actor.id,
        Claim.claimed_by_user_id == actor.id,
    ]
    if actor.role == "NGO_COORDINATOR" and actor.account_subtype != "individual_buyer":
        filters.append(Claim.ngo_org_id == actor.organization_id)
    claim = db.scalar(
        select(Claim)
        .where(Claim.donation_id == donation.id, Claim.status == "ACTIVE", or_(*filters))
        .order_by(Claim.id.desc())
        .limit(1)
    )
    if claim is None:
        raise AppError(
            status_code=403,
            code="FORBIDDEN_RECEIVER",
            message="Only the claiming receiver or verified NGO staff may conduct audit/handover.",
        )
    return donation, claim


def record_arrival(
    db: Session,
    *,
    donation_id: int,
    actor: User,
    now: datetime,
) -> tuple[Donation, Claim, list[int]]:
    donation, claim = _require_claiming_receiver_or_ngo(db, donation_id, actor)
    if donation.status not in ("AVAILABLE", "CLAIMED", "INSPECTION_PASSED"):
        raise AppError(status_code=409, code="INVALID_STATE_TRANSITION", message="Cannot mark arrival in this state.")
    claim.arrived_at = claim.arrived_at or now
    db.add(
        AuditEvent(
            donation_id=donation.id,
            actor_user_id=actor.id,
            actor_role=actor.role,
            action="RECEIVER_ARRIVED",
            old_state=donation.status,
            new_state=donation.status,
            reason="Collecting staff/receiver arrived at pickup point.",
            metadata_json={"claim_id": claim.id},
            created_at=now,
        )
    )
    evt = append_event(
        db,
        event_type="RECEIVER_ARRIVED",
        donation_id=donation.id,
        target_roles=["DONOR", "NGO_COORDINATOR", "RECEIVER", "ADMIN"],
        target_org_ids=[donation.donor_org_id, claim.ngo_org_id],
        payload={"donation_id": donation.id, "arrived_at": claim.arrived_at.isoformat()},
        created_at=now,
    )
    db.commit()
    db.refresh(donation)
    db.refresh(claim)
    return donation, claim, [evt.sequence_id]


def _validate_thermal_bounds(
    donation: Donation,
    *,
    temperature_c: float | None,
    temperature_ok: bool,
    settings: Settings,
    allow_probe_waiver: bool = False,
) -> None:
    if not temperature_ok:
        return
    if temperature_c is None and allow_probe_waiver:
        return
    if donation.storage_method == "cold":
        if temperature_c is None:
            raise AppError(
                status_code=422,
                code="TEMP_MEASUREMENT_REQUIRED",
                message="Numeric probe temperature_c is required for cold-stored bulk NGO food.",
                field_errors={"temperature_c": [f"Cold batches require probe <= {settings.cold_hold_max_c} C."]},
            )
        if temperature_c > settings.cold_hold_max_c:
            raise AppError(
                status_code=422,
                code="TEMP_EXCEEDS_COLD_LIMIT",
                message=f"Cold probe {temperature_c} C exceeds safe ceiling ({settings.cold_hold_max_c} C); record UNFIT_REJECT.",
                field_errors={"temperature_c": [f"Must be <= {settings.cold_hold_max_c} C to mark FIT_TO_EAT."]},
            )
    elif donation.storage_method == "hot" and settings.hot_hold_min_c is not None:
        if temperature_c is None:
            raise AppError(
                status_code=422,
                code="TEMP_MEASUREMENT_REQUIRED",
                message="Numeric probe temperature_c is required for hot-held bulk NGO food.",
                field_errors={"temperature_c": [f"Hot batches require probe >= {settings.hot_hold_min_c} C."]},
            )
        if temperature_c < settings.hot_hold_min_c:
            raise AppError(
                status_code=422,
                code="TEMP_BELOW_HOT_LIMIT",
                message=f"Hot probe {temperature_c} C is below safe minimum ({settings.hot_hold_min_c} C); record UNFIT_REJECT.",
                field_errors={"temperature_c": [f"Must be >= {settings.hot_hold_min_c} C to mark FIT_TO_EAT."]},
            )


def submit_inspection(
    db: Session,
    *,
    donation_id: int,
    actor: User,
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
    donation, claim = _require_claiming_receiver_or_ngo(db, donation_id, actor)

    if donation.status not in ("AVAILABLE", "CLAIMED", "INSPECTION_PASSED"):
        raise AppError(status_code=409, code="INVALID_STATE_TRANSITION", message=f"Cannot inspect listing in {donation.status}.")

    all_checks_ok = all([visual_ok, odour_ok, packaging_handling_ok, label_complete_ok, temperature_ok])
    if fit_decision == "FIT_TO_EAT" and not all_checks_ok:
        raise AppError(
            status_code=422,
            code="FAILED_CHECK_BLOCKS_PASS",
            message="Any failed mandatory check forces UNFIT_REJECT.",
            field_errors={"fit_decision": ["Cannot pass inspection when a mandatory check failed."]},
        )

    allow_probe_waiver = (actor.account_subtype == "individual_buyer") or (
        donation.routing_mode == "walkin_micro" and donation.storage_form == "PACKAGED"
    )
    if fit_decision == "FIT_TO_EAT":
        _validate_thermal_bounds(
            donation,
            temperature_c=temperature_c,
            temperature_ok=temperature_ok,
            settings=settings,
            allow_probe_waiver=allow_probe_waiver,
        )

    if donation.status == "INSPECTION_PASSED" and fit_decision == "FIT_TO_EAT":
        raise AppError(status_code=409, code="ALREADY_PASSED", message="Inspection already passed; can only fail before pickup.")

    target_orgs = [donation.donor_org_id, claim.ngo_org_id]

    if fit_decision == "UNFIT_REJECT":
        if claim.is_paid and len(notes.strip()) < 10 and not evidence_photo_path:
            raise AppError(
                status_code=422,
                code="REJECTION_DETAILS_REQUIRED",
                message="Provide defect notes (>=10 characters) or an evidence photo to reject a paid batch and trigger escrow refund.",
                field_errors={"notes": ["Describe the observed spoilage or seal defect (at least 10 characters)."]},
            )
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
            volunteer_user_id=actor.id,
            inspector_user_id=actor.id,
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
        donation.disposal_route = donation.disposal_route or "disposal"

        # Auto-refund any held escrow immediately when 5/5 physical audit fails
        refunded = auto_refund_escrow(db, donation_id=donation.id, claim_id=claim.id, reason="Failed 5/5 physical inspection", now=now)

        evt = transition_donation(
            db,
            donation=donation,
            to_status="REJECTED_AT_PICKUP",
            actor_user_id=actor.id,
            actor_role=actor.role,
            action="INSPECTION_REJECTED",
            reason=notes.strip(),
            now=now,
            target_org_ids=target_orgs,
            metadata={"auto_refunded_txs": refunded, "disposal_route": donation.disposal_route},
        )
        append_notification(
            db,
            organization_id=donation.donor_org_id,
            donation_id=donation.id,
            kind="INSPECTION_REJECTED",
            title=f"Handover blocked ({donation.disposal_route}): {donation.food_name}",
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

    valid_until = min(now + timedelta(minutes=settings.inspection_valid_min), donation.pickup_deadline)
    insp = Inspection(
        donation_id=donation.id,
        claim_id=claim.id,
        volunteer_user_id=actor.id,
        inspector_user_id=actor.id,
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
        actor_user_id=actor.id,
        actor_role=actor.role,
        action="INSPECTION_PASSED",
        reason=notes.strip(),
        now=now,
        target_org_ids=target_orgs,
        metadata={"valid_until": valid_until.isoformat(), "measured_weight_kg": measured_weight_kg},
    )
    append_notification(
        db,
        organization_id=donation.donor_org_id,
        donation_id=donation.id,
        kind="INSPECTION_PASSED",
        title=f"5/5 audit passed: {donation.food_name}",
        body="Generate the one-time handover code for the collecting receiver.",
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
            message="Pickup code can be generated only after 5/5 audit INSPECTION_PASSED.",
        )

    passed_insp = db.scalar(
        select(Inspection)
        .where(
            Inspection.donation_id == donation.id,
            Inspection.fit_decision == "FIT_TO_EAT",
            Inspection.voided_at.is_(None),
        )
        .order_by(Inspection.id.desc())
        .limit(1)
    )
    claim = db.get(Claim, passed_insp.claim_id) if passed_insp is not None else None
    if claim is None or claim.status != "ACTIVE":
        claim = db.scalar(
            select(Claim)
            .where(Claim.donation_id == donation.id, Claim.status == "ACTIVE")
            .order_by(Claim.id.desc())
            .limit(1)
        )
    if claim is None:
        raise AppError(status_code=409, code="ACTIVE_CLAIM_REQUIRED", message="An active claim is required before handover.")
    if claim.is_paid and claim.payment_status not in ("ESCROW_HELD", "SETTLED"):
        raise AppError(status_code=402, code="ESCROW_PAYMENT_REQUIRED", message="Paid order must be held in escrow before OTP release.")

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
    receiver_uid = claim.receiver_user_id or claim.claimed_by_user_id
    token = HandoverToken(
        donation_id=donation.id,
        claim_id=claim.id,
        volunteer_user_id=receiver_uid,
        receiver_user_id=receiver_uid,
        otp_salt=salt,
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
    append_security_audit(
        db,
        event_type="HANDOVER_TOKEN_GENERATED",
        severity="INFO",
        actor_user_id=donor.id,
        actor_role=donor.login_role,
        target_table="handover_tokens",
        target_id=claim.id,
        donation_id=donation.id,
        details={"receiver_user_id": receiver_uid},
        created_at=now,
    )
    db.commit()
    qr_payload = f"RESCUEBYTE:{donation.id}:{raw_code}"
    return {
        "donation_id": donation.id,
        "code": raw_code,
        "qr_payload": qr_payload,
        "qr_data_url": generate_qr_data_url(qr_payload),
        "expires_at": expires_at,
        "receiver_user_id": receiver_uid,
    }


def verify_handover_token(
    db: Session,
    *,
    donation_id: int,
    actor: User,
    submitted_code: str,
    now: datetime,
    settings: Settings,
) -> tuple[Donation, list[int]]:
    run_timeout_sweep(db, now=now, settings=settings)
    donation, claim = _require_claiming_receiver_or_ngo(db, donation_id, actor)

    candidate = submitted_code.strip().upper()
    if candidate.startswith("RESCUEBYTE:"):
        parts = candidate.split(":")
        if len(parts) == 3 and parts[1] == str(donation.id):
            candidate = parts[2]
        else:
            raise AppError(status_code=422, code="TOKEN_MISMATCH", message="QR code does not belong to this listing.")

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
        raise AppError(status_code=409, code="INSPECTION_NOT_PASSED", message="Valid passed 5/5 inspection is required before pickup.")
    if claim.is_paid and claim.payment_status not in ("ESCROW_HELD", "SETTLED"):
        raise AppError(status_code=402, code="ESCROW_PAYMENT_REQUIRED", message="Paid escrow must settle before handover.")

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
    target_orgs = [donation.donor_org_id, claim.ngo_org_id]
    release_escrow_for_claim(db, claim_id=claim.id, now=now)

    evt = transition_donation(
        db,
        donation=donation,
        to_status="PICKED_UP",
        actor_user_id=actor.id,
        actor_role=actor.role,
        action="HANDOVER_VERIFIED",
        reason="One-time pickup code verified by claiming receiver/NGO staff.",
        now=now,
        target_org_ids=target_orgs,
    )
    append_notification(
        db,
        organization_id=donation.donor_org_id,
        donation_id=donation.id,
        kind="PICKED_UP",
        title=f"Picked up: {donation.food_name}",
        body="Handover code verified and custody transferred.",
        created_at=now,
    )
    append_notification(
        db,
        organization_id=claim.ngo_org_id,
        donation_id=donation.id,
        kind="PICKED_UP",
        title=f"In transit: {donation.food_name}",
        body="Handover verified; confirm final delivery receipt.",
        created_at=now,
    )
    db.commit()
    db.refresh(donation)
    return donation, [evt.sequence_id]
