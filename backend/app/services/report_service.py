"""Delivery confirmation, tamper-hashed FSSAI Schedule-II log, once-only ImpactEvent, and tenant-scoped EOD reports."""

import csv
from datetime import UTC, datetime, time, timedelta
import hashlib
from io import StringIO
import json
from statistics import median
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db.models import (
    Claim,
    Delivery,
    Donation,
    FssaiSchedule2Log,
    ImpactEvent,
    Inspection,
    Organization,
    User,
)
from app.schemas.common import AppError
from app.services.event_bus import append_notification
from app.services.payment_provider import auto_refund_escrow, release_escrow_for_claim
from app.services.state_machine import transition_donation


def escape_csv_cell(value: object) -> str:
    """Escape formula-injection prefixes (=, +, -, @, tab, CR, LF, leading space+formula) per PRD FR-12."""
    if value is None:
        return ""
    s = str(value)
    stripped = s.lstrip(" ")
    if s and (s[0] in ("=", "+", "-", "@", "\t", "\r", "\n") or (stripped and stripped[0] in ("=", "+", "-", "@"))):
        return f"'{s}"
    return s


def _create_schedule2_log_if_missing(
    db: Session,
    *,
    donation: Donation,
    claim: Claim,
    delivery: Delivery,
    tz_name: str,
    now: datetime,
) -> None:
    if db.scalar(select(FssaiSchedule2Log.id).where(FssaiSchedule2Log.claim_id == claim.id)) is not None:
        return
    donor_org = db.get(Organization, donation.donor_org_id)
    ngo_org = db.get(Organization, claim.ngo_org_id)
    insp = db.scalar(select(Inspection).where(Inspection.claim_id == claim.id).order_by(Inspection.id.desc()).limit(1))
    tz = ZoneInfo(tz_name)
    donor_details = f"{donor_org.name if donor_org else ''} | {donation.pickup_address} | FSSAI: {donor_org.fssai_number if donor_org else 'N/A'}"
    ngo_details = f"{ngo_org.name if ngo_org else ''} | {ngo_org.address if ngo_org else ''} | FSSAI: {ngo_org.fssai_number if ngo_org else 'N/A'}"
    payload = {
        "claim_id": claim.id,
        "donation_id": donation.id,
        "donor": donor_details,
        "receiver": ngo_details,
        "food": donation.food_name,
        "qty_kg": donation.weight_kg,
        "received_kg": delivery.received_weight_kg,
        "temp_c": insp.temperature_c if insp else donation.temperature_c,
    }
    digest = hashlib.sha256(json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")).hexdigest()
    db.add(
        FssaiSchedule2Log(
            claim_id=claim.id,
            donation_id=donation.id,
            donor_details=donor_details,
            ngo_receiver_details=ngo_details,
            donation_date_ist=donation.created_at.astimezone(tz).strftime("%Y-%m-%d"),
            food_item_name=donation.food_name,
            batch_number=donation.batch_number or f"BATCH-{donation.id}",
            mfg_or_prepared_date=donation.prepared_at.astimezone(tz).strftime("%Y-%m-%d %H:%M IST"),
            best_before_expiry=donation.use_by_at.astimezone(tz).strftime("%Y-%m-%d %H:%M IST"),
            qty_donated_kg=donation.weight_kg,
            food_temp_c=insp.temperature_c if insp else donation.temperature_c,
            qty_distributed_kg=delivery.distributed_qty_kg,
            distribution_area=delivery.distribution_area,
            distribution_date_ist=delivery.distributed_at.astimezone(tz).strftime("%Y-%m-%d") if delivery.distributed_at else None,
            content_sha256=digest,
            pdf_storage_path=f"schedule2/claim_{claim.id}.json",
            created_at=now,
        )
    )


def confirm_delivery(
    db: Session,
    *,
    donation_id: int,
    ngo_org_id: int,
    coordinator: User,
    outcome: str,
    received_weight_kg: float | None,
    condition_notes: str | None,
    failure_reason: str | None,
    now: datetime,
    settings: Settings,
) -> tuple[Donation, Delivery, list[int]]:
    donation = db.get(Donation, donation_id)
    if donation is None:
        raise AppError(status_code=404, code="DONATION_NOT_FOUND", message="Donation not found.")
    latest_claim = db.scalar(select(Claim).where(Claim.donation_id == donation.id).order_by(Claim.id.desc()).limit(1))
    if latest_claim is None or (latest_claim.ngo_org_id != ngo_org_id and latest_claim.receiver_user_id != coordinator.id):
        raise AppError(status_code=403, code="FORBIDDEN_CLAIM", message="Only the claiming organization or receiver can confirm delivery.")
    if donation.status != "PICKED_UP":
        raise AppError(status_code=409, code="INVALID_STATE_TRANSITION", message="Delivery can only be confirmed after verified pickup.")
    from sqlalchemy import or_

    claim_filters = [
        Claim.receiver_user_id == coordinator.id,
        Claim.claimed_by_user_id == coordinator.id,
    ]
    if coordinator.account_subtype != "individual_buyer":
        claim_filters.append(Claim.ngo_org_id == ngo_org_id)
    claim = db.scalar(
        select(Claim)
        .where(Claim.donation_id == donation.id, Claim.status == "ACTIVE", or_(*claim_filters))
        .order_by(Claim.id.desc())
        .limit(1)
    )
    if claim is None:
        raise AppError(status_code=409, code="NO_ACTIVE_CLAIM", message="Active claim not found for delivery.")

    if outcome == "COMPLETED" and donation.use_by_at <= now:
        raise AppError(
            status_code=409,
            code="PAST_USE_BY",
            message="Food is past its use-by time and must be recorded as DELIVERY_FAILED.",
        )

    target_orgs = [donation.donor_org_id, claim.ngo_org_id]

    if outcome == "COMPLETED":
        if received_weight_kg is None or received_weight_kg <= 0:
            raise AppError(
                status_code=422,
                code="WEIGHT_REQUIRED",
                message="Received weight in kg is required for completed deliveries.",
                field_errors={"received_weight_kg": ["Enter received weight > 0."]},
            )
        delivery = Delivery(
            donation_id=donation.id,
            claim_id=claim.id,
            confirmed_by_user_id=coordinator.id,
            outcome="COMPLETED",
            received_weight_kg=received_weight_kg,
            condition_notes=(condition_notes or "").strip() or "Received intact",
            created_at=now,
        )
        db.add(delivery)
        claim.status = "COMPLETED"
        claim.ended_at = now
        claim.end_reason = "Delivery confirmed"
        donation.delivered_at = now
        release_escrow_for_claim(db, claim_id=claim.id, now=now)

        if db.scalar(select(ImpactEvent).where(ImpactEvent.donation_id == donation.id)) is None:
            db.add(
                ImpactEvent(
                    donation_id=donation.id,
                    ngo_org_id=ngo_org_id,
                    rescued_weight_kg=received_weight_kg,
                    estimated_servings=round(received_weight_kg / settings.kg_per_serving, 1),
                    created_at=now,
                )
            )
        _create_schedule2_log_if_missing(
            db, donation=donation, claim=claim, delivery=delivery, tz_name=settings.display_timezone, now=now
        )
        evt = transition_donation(
            db,
            donation=donation,
            to_status="COMPLETED",
            actor_user_id=coordinator.id,
            actor_role=coordinator.role,
            action="DELIVERY_COMPLETED",
            reason=delivery.condition_notes or "Completed",
            now=now,
            target_org_ids=target_orgs,
            metadata={"received_weight_kg": received_weight_kg},
        )
        append_notification(
            db,
            organization_id=donation.donor_org_id,
            donation_id=donation.id,
            kind="DELIVERY_COMPLETED",
            title=f"Rescue completed: {donation.food_name}",
            body=f"Confirmed {received_weight_kg} kg received intact.",
            created_at=now,
        )
    else:
        if not failure_reason or len(failure_reason.strip()) < 3:
            raise AppError(
                status_code=422,
                code="REASON_REQUIRED",
                message="Failure reason is required when marking DELIVERY_FAILED.",
                field_errors={"failure_reason": ["Provide a reason (>= 3 chars)."]},
            )
        delivery = Delivery(
            donation_id=donation.id,
            claim_id=claim.id,
            confirmed_by_user_id=coordinator.id,
            outcome="DELIVERY_FAILED",
            received_weight_kg=received_weight_kg,
            condition_notes=(condition_notes or "").strip() or None,
            failure_reason=failure_reason.strip(),
            created_at=now,
        )
        db.add(delivery)
        claim.status = "FAILED"
        claim.ended_at = now
        claim.end_reason = failure_reason.strip()
        auto_refund_escrow(db, donation_id=donation.id, claim_id=claim.id, reason=failure_reason.strip(), now=now)
        evt = transition_donation(
            db,
            donation=donation,
            to_status="DELIVERY_FAILED",
            actor_user_id=coordinator.id,
            actor_role=coordinator.role,
            action="DELIVERY_FAILED",
            reason=failure_reason.strip(),
            now=now,
            target_org_ids=target_orgs,
        )
        append_notification(
            db,
            organization_id=donation.donor_org_id,
            donation_id=donation.id,
            kind="DELIVERY_FAILED",
            title=f"Delivery failed: {donation.food_name}",
            body=failure_reason.strip(),
            created_at=now,
        )

    db.commit()
    db.refresh(donation)
    db.refresh(delivery)
    return donation, delivery, [evt.sequence_id]


def record_distribution(
    db: Session,
    *,
    donation_id: int,
    ngo_org_id: int,
    distributed_qty_kg: float,
    distribution_area: str,
    distributed_at: datetime,
) -> Delivery:
    donation = db.get(Donation, donation_id)
    if donation is None:
        raise AppError(status_code=404, code="DONATION_NOT_FOUND", message="Donation not found.")
    if donation.status != "COMPLETED":
        raise AppError(status_code=409, code="NOT_COMPLETED", message="Distribution can be logged only on COMPLETED deliveries.")
    delivery = db.scalar(select(Delivery).where(Delivery.donation_id == donation.id))
    claim = db.scalar(select(Claim).where(Claim.donation_id == donation.id, Claim.ngo_org_id == ngo_org_id))
    if delivery is None or claim is None:
        raise AppError(status_code=403, code="FORBIDDEN_CLAIM", message="Only the claiming NGO can record distribution.")

    delivery.distributed_qty_kg = distributed_qty_kg
    delivery.distribution_area = distribution_area.strip()
    delivery.distributed_at = distributed_at
    s2 = db.scalar(select(FssaiSchedule2Log).where(FssaiSchedule2Log.claim_id == claim.id))
    if s2 is not None:
        s2.qty_distributed_kg = distributed_qty_kg
        s2.distribution_area = delivery.distribution_area
        s2.distribution_date_ist = distributed_at.strftime("%Y-%m-%d")
    db.commit()
    db.refresh(delivery)
    return delivery


def build_dashboard_summary(db: Session, *, settings: Settings) -> dict[str, object]:
    rescued_kg = float(db.scalar(select(func.coalesce(func.sum(ImpactEvent.rescued_weight_kg), 0.0))) or 0.0)
    est_servings = round(rescued_kg / settings.kg_per_serving, 1)
    co2e_avoided = round(rescued_kg * settings.co2e_per_kg, 2) if settings.co2e_per_kg is not None else None

    final_inspections = db.scalars(select(Inspection).where(Inspection.voided_at.is_(None))).all()
    if final_inspections:
        passed_count = sum(1 for i in final_inspections if i.fit_decision == "FIT_TO_EAT")
        inspection_pass_rate = round(passed_count / len(final_inspections), 4)
    else:
        inspection_pass_rate = None

    submitted_total = db.scalar(select(func.count(Donation.id)).where(Donation.submitted_at.is_not(None))) or 0
    rejected_total = db.scalar(
        select(func.count(Donation.id)).where(Donation.status.in_(["REJECTED", "REJECTED_AT_PICKUP"]))
    ) or 0
    rejection_rate = round(rejected_total / submitted_total, 4) if submitted_total > 0 else None

    completed_donations = db.scalars(
        select(Donation).where(
            Donation.status == "COMPLETED",
            Donation.claimed_at.is_not(None),
            Donation.delivered_at.is_not(None),
        )
    ).all()
    durations_min = [
        max(0.0, (d.delivered_at - d.claimed_at).total_seconds() / 60.0)
        for d in completed_donations
        if d.delivered_at and d.claimed_at
    ]
    median_claim_to_delivery_min = round(float(median(durations_min)), 1) if durations_min else None

    active_claims = db.scalar(select(func.count(Claim.id)).where(Claim.status == "ACTIVE")) or 0
    completed_count = db.scalar(select(func.count(Donation.id)).where(Donation.status == "COMPLETED")) or 0

    return {
        "rescued_weight_kg": round(rescued_kg, 2),
        "estimated_servings": est_servings,
        "co2e_avoided_kg": co2e_avoided,
        "inspection_pass_rate": inspection_pass_rate,
        "rejection_rate": rejection_rate,
        "median_claim_to_delivery_min": median_claim_to_delivery_min,
        "active_claims": int(active_claims),
        "completed_rescues": int(completed_count),
        "ml_status": "ML unavailable: rules-based mode",
        "labels": {
            "rescued_weight_kg": "Measured",
            "estimated_servings": f"Estimate (kg / {settings.kg_per_serving})",
            "co2e_avoided_kg": "Hidden until cited factor configured" if co2e_avoided is None else "Estimate",
            "inspection_pass_rate": "Measured",
            "rejection_rate": "Measured",
            "median_claim_to_delivery_min": "Measured",
            "active_claims": "Live count",
        },
    }


def build_eod_report(
    db: Session,
    *,
    report_date: str,
    tz_name: str,
    settings: Settings,
    scoped_org_id: int | None = None,
) -> dict[str, object]:
    """Build daily report scoped strictly to caller organization unless scoped_org_id is None (ADMIN)."""
    try:
        tz = ZoneInfo(tz_name)
    except Exception as exc:
        raise AppError(status_code=422, code="INVALID_TIMEZONE", message=f"Unknown timezone: {tz_name}") from exc

    try:
        day = datetime.strptime(report_date, "%Y-%m-%d").date()
    except ValueError as exc:
        raise AppError(status_code=422, code="INVALID_DATE", message="Date must be YYYY-MM-DD.") from exc

    local_start = datetime.combine(day, time.min, tzinfo=tz)
    local_end = local_start + timedelta(days=1)
    utc_start = local_start.astimezone(UTC)
    utc_end = local_end.astimezone(UTC)

    all_donations = db.scalars(select(Donation).order_by(Donation.id.asc())).all()
    rows: list[dict[str, object]] = []
    total_declared_kg = 0.0
    total_rescued_kg = 0.0
    completed_count = 0
    rejected_count = 0

    for d in all_donations:
        anchor = d.delivered_at or d.submitted_at or d.created_at
        if not (utc_start <= anchor < utc_end):
            continue
        claim = db.scalar(select(Claim).where(Claim.donation_id == d.id).order_by(Claim.id.desc()).limit(1))
        if scoped_org_id is not None:
            is_donor = d.donor_org_id == scoped_org_id
            is_claimer = claim is not None and claim.ngo_org_id == scoped_org_id
            if not (is_donor or is_claimer):
                continue

        donor_org = db.get(Organization, d.donor_org_id)
        delivery = db.scalar(select(Delivery).where(Delivery.donation_id == d.id))
        ngo_org = db.get(Organization, claim.ngo_org_id) if claim else None

        received_kg = delivery.received_weight_kg if (delivery and delivery.outcome == "COMPLETED") else 0.0
        total_declared_kg += d.weight_kg
        if d.status == "COMPLETED":
            completed_count += 1
            total_rescued_kg += float(received_kg or 0.0)
        if d.status in ("REJECTED", "REJECTED_AT_PICKUP"):
            rejected_count += 1

        rows.append(
            {
                "donation_id": d.id,
                "food_name": d.food_name,
                "donor_name": donor_org.name if donor_org else "",
                "ngo_name": ngo_org.name if ngo_org else "",
                "status": d.status,
                "diet_type": d.diet_type,
                "declared_weight_kg": round(d.weight_kg, 2),
                "received_weight_kg": round(float(received_kg or 0.0), 2),
                "anchor_time_local": anchor.astimezone(tz).isoformat(),
                "distributed_area": delivery.distribution_area if delivery else None,
            }
        )

    return {
        "date": report_date,
        "timezone": tz_name,
        "rows": rows,
        "totals": {
            "total_listings": len(rows),
            "completed_rescues": completed_count,
            "rejected_listings": rejected_count,
            "total_declared_kg": round(total_declared_kg, 2),
            "total_rescued_kg": round(total_rescued_kg, 2),
            "estimated_servings": round(total_rescued_kg / settings.kg_per_serving, 1),
        },
    }


def render_eod_csv(report: dict[str, object]) -> str:
    buf = StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "donation_id",
            "food_name",
            "donor_name",
            "ngo_name",
            "status",
            "diet_type",
            "declared_weight_kg",
            "received_weight_kg",
            "local_timestamp",
            "distributed_area",
        ]
    )
    for r in report["rows"]:  # type: ignore[index]
        writer.writerow(
            [
                escape_csv_cell(r["donation_id"]),
                escape_csv_cell(r["food_name"]),
                escape_csv_cell(r["donor_name"]),
                escape_csv_cell(r["ngo_name"]),
                escape_csv_cell(r["status"]),
                escape_csv_cell(r["diet_type"]),
                escape_csv_cell(r["declared_weight_kg"]),
                escape_csv_cell(r["received_weight_kg"]),
                escape_csv_cell(r["anchor_time_local"]),
                escape_csv_cell(r["distributed_area"] or ""),
            ]
        )
    return buf.getvalue()
