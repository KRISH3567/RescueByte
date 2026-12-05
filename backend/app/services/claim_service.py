"""Atomic claiming, 3 kg / 2 slots buyer quota, 5-min auto-decay cron, cooldowns & timeout sweep."""

from datetime import datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import Settings
from app.db.models import Claim, Donation, Inspection, Organization, User
from app.schemas.common import AppError
from app.services.audit_service import append_security_audit
from app.services.event_bus import append_notification
from app.services.geo_service import ngo_matches_donation, purge_expired_location_pings
from app.services.payment_provider import auto_refund_escrow, create_or_bypass_claim_payment
from app.services.state_machine import transition_donation


def _check_ngo_cooldown(ngo: Organization, now: datetime) -> None:
    if ngo.cooldown_until is not None and ngo.cooldown_until > now:
        raise AppError(
            status_code=403,
            code="NGO_CLAIM_COOLDOWN",
            message=f"Claim cooldown active until {ngo.cooldown_until.isoformat()} due to repeated claim timeouts.",
        )


def claim_donation(
    db: Session,
    *,
    donation_id: int,
    ngo: Organization,
    coordinator: User,
    eta_minutes: int,
    now: datetime,
    settings: Settings,
    claim_intent: str = "ngo",
    requested_kg: float | None = None,
) -> tuple[Donation, Claim, list[int]]:
    if coordinator.login_role not in ("receiver", "admin"):
        raise AppError(status_code=403, code="FORBIDDEN_RECEIVER", message="Only verified receiver accounts can claim food.")
    if eta_minutes < settings.eta_min_minutes or eta_minutes > settings.eta_max_minutes:
        raise AppError(
            status_code=422,
            code="INVALID_ETA",
            message=f"ETA must be between {settings.eta_min_minutes} and {settings.eta_max_minutes} minutes.",
            field_errors={"eta_minutes": [f"Must be between {settings.eta_min_minutes} and {settings.eta_max_minutes}."]},
        )

    donation = db.get(Donation, donation_id)
    if donation is None:
        raise AppError(status_code=404, code="DONATION_NOT_FOUND", message="Donation not found.")
    if donation.pickup_deadline <= now or donation.use_by_at <= now:
        raise AppError(status_code=409, code="DONATION_EXPIRED", message="Cannot claim an expired listing.")
    if donation.is_price_flagged:
        raise AppError(status_code=409, code="LISTING_PRICE_FLAGGED", message="Listing is under admin price review.")

    is_personal = coordinator.account_subtype == "individual_buyer" or claim_intent == "personal"
    if is_personal:
        if donation.visibility == "ngo_only":
            raise AppError(status_code=403, code="NGO_ONLY_BATCH", message="This batch is restricted to verified NGOs.")
        if donation.routing_mode == "bulk_ngo" or donation.weight_kg >= 10.0:
            raise AppError(status_code=403, code="BULK_NGO_ONLY", message="Batches >= 10 kg are routed exclusively to verified NGOs.")
        qty_kg = float(requested_kg if requested_kg is not None else min(1.0, donation.remaining_kg or donation.weight_kg))
        if qty_kg <= 0 or qty_kg > 3.0:
            raise AppError(status_code=422, code="BUYER_SLOT_LIMIT", message="Individual buyers may reserve at most 3.0 kg per day.")
    else:
        if ngo.verified_status != "VERIFIED" or not ngo.is_verified:
            raise AppError(status_code=403, code="ORG_UNVERIFIED", message="Only VERIFIED NGOs/receivers can claim NGO batches.")
        _check_ngo_cooldown(ngo, now)
        if ngo.org_type == "NGO":
            matched, _dist = ngo_matches_donation(ngo, donation, settings=settings, now_utc=now)
            if not matched:
                raise AppError(
                    status_code=403,
                    code="NGO_NOT_ELIGIBLE",
                    message="Listing does not match your NGO's radius, diet types, capacity, or operating hours.",
                )
        qty_kg = float(requested_kg if requested_kg is not None else (donation.remaining_kg or donation.weight_kg))

    eta_arrival = now + timedelta(minutes=eta_minutes)
    if eta_arrival >= donation.pickup_deadline:
        raise AppError(
            status_code=422,
            code="ETA_PAST_DEADLINE",
            message="Estimated arrival (now + ETA) must be before pickup deadline.",
            field_errors={"eta_minutes": ["Arrival exceeds pickup deadline."]},
        )

    day_ist = now.astimezone(ZoneInfo(settings.display_timezone)).strftime("%Y-%m-%d")
    if is_personal:
        daily_kg = float(
            db.scalar(
                select(func.coalesce(func.sum(Claim.claimed_qty_kg), 0.0)).where(
                    Claim.receiver_user_id == coordinator.id,
                    Claim.claim_day_ist == day_ist,
                    Claim.status != "CANCELLED",
                    Claim.claim_intent == "personal",
                )
            )
            or 0.0
        )
        daily_slots = int(
            db.scalar(
                select(func.coalesce(func.sum(Claim.slot_count), 0)).where(
                    Claim.receiver_user_id == coordinator.id,
                    Claim.claim_day_ist == day_ist,
                    Claim.status != "CANCELLED",
                    Claim.claim_intent == "personal",
                )
            )
            or 0
        )
        if (daily_kg + qty_kg) > 3.0 or (daily_slots + 1) > 2:
            raise AppError(
                status_code=409,
                code="BUYER_DAILY_QUOTA_EXCEEDED",
                message="Individual buyer limit exceeded (max 3.0 kg and max 2 slots per IST day).",
            )

    if is_personal:
        allowed_statuses = ("AVAILABLE", "CLAIMED")
    else:
        allowed_statuses = ("AVAILABLE",)
    if donation.status not in allowed_statuses:
        raise AppError(status_code=409, code="CLAIM_CONFLICT", message="Listing is not AVAILABLE to claim.")

    avail_kg = donation.remaining_kg if donation.remaining_kg and donation.remaining_kg > 0 else donation.weight_kg
    if avail_kg < qty_kg:
        raise AppError(status_code=409, code="INSUFFICIENT_REMAINING_KG", message=f"Only {avail_kg} kg remaining.")

    new_remaining = round(max(0.0, avail_kg - qty_kg), 3)
    claim_deadline = min(eta_arrival + timedelta(minutes=settings.claim_grace_min), donation.pickup_deadline)
    expected_version = donation.version
    next_status = "CLAIMED" if (not is_personal or new_remaining <= 0.001) else donation.status

    res = db.execute(
        update(Donation)
        .where(
            Donation.id == donation.id,
            Donation.status == donation.status,
            Donation.version == expected_version,
        )
        .values(
            remaining_kg=new_remaining,
            status=next_status,
            version=expected_version + 1,
            facts_locked_at=donation.facts_locked_at or now,
            claimed_at=donation.claimed_at or now,
            claim_deadline=claim_deadline,
            updated_at=now,
        )
    )
    if (res.rowcount or 0) != 1:
        db.rollback()
        raise AppError(status_code=409, code="CLAIM_CONFLICT", message="Listing was concurrently claimed.")

    db.refresh(donation)
    unit_price = Decimal(donation.asking_price or Decimal("0.00")).quantize(Decimal("0.01"))
    total_amt = (unit_price * Decimal(str(qty_kg))).quantize(Decimal("0.01"))

    resolved_intent = "personal" if is_personal else claim_intent
    claim = Claim(
        donation_id=donation.id,
        ngo_org_id=ngo.id,
        claimed_by_user_id=coordinator.id,
        receiver_user_id=coordinator.id,
        assigned_volunteer_id=None,
        claim_intent=resolved_intent,
        claimed_qty_kg=qty_kg,
        slot_count=1,
        claim_day_ist=day_ist,
        is_paid=total_amt > Decimal("0.00"),
        unit_price_inr=unit_price,
        total_amount_inr=total_amt,
        payment_status="PENDING" if total_amt > Decimal("0.00") else "NONE",
        eta_minutes=eta_minutes,
        status="ACTIVE",
        claimed_at=now,
        claim_deadline=claim_deadline,
    )
    try:
        db.add(claim)
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status_code=409, code="CLAIM_CONFLICT", message="Active NGO claim already exists.") from exc

    create_or_bypass_claim_payment(db, claim=claim, donation=donation, payer=coordinator, now=now, settings=settings)

    append_security_audit(
        db,
        event_type="LISTING_CLAIMED",
        severity="INFO",
        actor_user_id=coordinator.id,
        actor_role=coordinator.login_role,
        target_table="claims",
        target_id=claim.id,
        donation_id=donation.id,
        details={"intent": resolved_intent, "qty_kg": qty_kg, "total_amount_inr": str(total_amt)},
        created_at=now,
    )

    from app.services.event_bus import append_event

    evt = append_event(
        db,
        event_type="DONATION_CLAIMED",
        donation_id=donation.id,
        target_roles=["DONOR", "NGO_COORDINATOR", "RECEIVER", "ADMIN"],
        target_org_ids=[donation.donor_org_id, ngo.id],
        payload={
            "donation_id": donation.id,
            "old_state": "AVAILABLE",
            "new_state": donation.status,
            "action": "NGO_CLAIMED",
            "ngo_org_id": ngo.id,
            "ngo_name": ngo.name,
            "claimed_qty_kg": qty_kg,
            "claim_deadline": claim_deadline.isoformat(),
            "occurred_at": now.isoformat(),
        },
        created_at=now,
    )
    append_notification(
        db,
        organization_id=donation.donor_org_id,
        donation_id=donation.id,
        kind="LISTING_CLAIMED",
        title=f"Claimed: {donation.food_name}",
        body=f"{ngo.name} claimed {qty_kg} kg (ETA {eta_minutes} min).",
        created_at=now,
    )
    db.commit()
    db.refresh(donation)
    db.refresh(claim)
    return donation, claim, [evt.sequence_id]


def release_claim(
    db: Session,
    *,
    donation_id: int,
    ngo_org_id: int,
    coordinator: User,
    reason: str,
    now: datetime,
) -> tuple[Donation, list[int]]:
    donation = db.get(Donation, donation_id)
    if donation is None:
        raise AppError(status_code=404, code="DONATION_NOT_FOUND", message="Donation not found.")
    if donation.status not in ("CLAIMED", "INSPECTION_PASSED", "AVAILABLE"):
        raise AppError(status_code=409, code="INVALID_STATE_TRANSITION", message=f"Cannot release in state {donation.status}.")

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
        raise AppError(status_code=403, code="FORBIDDEN_CLAIM", message="No active claim owned by your account to release.")

    if donation.status == "INSPECTION_PASSED":
        insp = db.scalar(
            select(Inspection)
            .where(Inspection.claim_id == claim.id, Inspection.voided_at.is_(None))
            .order_by(Inspection.id.desc())
            .limit(1)
        )
        if insp is not None:
            insp.voided_at = now
        donation.inspection_valid_until = None
        donation.inspected_at = None

    auto_refund_escrow(db, donation_id=donation.id, claim_id=claim.id, reason=f"Claim released: {reason.strip()}", now=now)
    claim.status = "RELEASED"
    claim.ended_at = now
    claim.end_reason = reason.strip()
    donation.remaining_kg = round(min(donation.weight_kg, (donation.remaining_kg or 0.0) + (claim.claimed_qty_kg or 0.0)), 3)
    other_active = db.scalar(select(Claim.id).where(Claim.donation_id == donation.id, Claim.status == "ACTIVE").limit(1))
    if other_active is None:
        donation.claimed_at = None
        donation.claim_deadline = None

    still_eligible = donation.pickup_deadline > now and donation.use_by_at > now
    target_status = "AVAILABLE" if still_eligible else "EXPIRED"
    evt = transition_donation(
        db,
        donation=donation,
        to_status=target_status,
        actor_user_id=coordinator.id,
        actor_role=coordinator.role,
        action="NGO_RELEASED_CLAIM",
        reason=reason.strip(),
        now=now,
        target_org_ids=[donation.donor_org_id, claim.ngo_org_id],
    )
    append_notification(
        db,
        organization_id=donation.donor_org_id,
        donation_id=donation.id,
        kind="CLAIM_RELEASED",
        title=f"Claim released: {donation.food_name}",
        body=reason.strip(),
        created_at=now,
    )
    db.commit()
    db.refresh(donation)
    return donation, [evt.sequence_id]


def run_timeout_sweep(db: Session, *, now: datetime, settings: Settings) -> dict[str, int]:
    """5-min auto-decay pricing + expire overdue listings + lapse stale inspections + refund & release timed-out claims."""
    counts = {
        "expired": 0,
        "delivery_failed": 0,
        "lapsed_inspections": 0,
        "timed_out_claims": 0,
        "price_decayed": 0,
        "purged_pings": 0,
    }
    seq_ids: list[int] = []

    # 0. Auto-Decay on unclaimed paid batches (+45m -> 25% cap; T-60m -> Rs 0 Free)
    decay_candidates = db.scalars(
        select(Donation).where(
            Donation.status == "AVAILABLE",
            Donation.auto_free_optin.is_(True),
            Donation.asking_price > 0,
            Donation.pickup_deadline > now,
        )
    ).all()
    for d in decay_candidates:
        time_to_deadline = d.pickup_deadline - now
        age_since_submit = (now - d.submitted_at) if d.submitted_at else timedelta(0)
        if time_to_deadline <= timedelta(minutes=60) and d.decay_stage < 2:
            d.asking_price = Decimal("0.00")
            d.decay_stage = 2
            d.updated_at = now
            counts["price_decayed"] += 1
        elif age_since_submit >= timedelta(minutes=45) and d.decay_stage < 1 and d.retail_price > 0:
            cap_25 = (Decimal(d.retail_price) * Decimal("0.25")).quantize(Decimal("0.01"))
            if Decimal(d.asking_price) > cap_25:
                d.asking_price = cap_25
            d.decay_stage = 1
            d.updated_at = now
            counts["price_decayed"] += 1

    # 1. Expire pre-pickup donations past pickup_deadline or use_by_at
    overdue = db.scalars(
        select(Donation).where(
            Donation.status.in_(["DRAFT", "PENDING_REVIEW", "AVAILABLE", "CLAIMED", "INSPECTION_PASSED"]),
            (Donation.pickup_deadline <= now) | (Donation.use_by_at <= now),
        )
    ).all()
    for d in overdue:
        active_claim = db.scalar(select(Claim).where(Claim.donation_id == d.id, Claim.status == "ACTIVE"))
        target_orgs = [d.donor_org_id]
        if active_claim is not None:
            active_claim.status = "TIMED_OUT"
            active_claim.ended_at = now
            active_claim.end_reason = "Pickup deadline or use-by time elapsed."
            target_orgs.append(active_claim.ngo_org_id)
            auto_refund_escrow(db, donation_id=d.id, claim_id=active_claim.id, reason="Listing expired before pickup", now=now)
        evt = transition_donation(
            db,
            donation=d,
            to_status="EXPIRED",
            actor_user_id=None,
            actor_role="SYSTEM",
            action="TIMEOUT_EXPIRED",
            reason="Pickup deadline or use-by time elapsed.",
            now=now,
            target_org_ids=target_orgs,
        )
        seq_ids.append(evt.sequence_id)
        counts["expired"] += 1

    # 2. Fail PICKED_UP deliveries if use_by_at passed before confirmation
    overdue_pickups = db.scalars(
        select(Donation).where(Donation.status == "PICKED_UP", Donation.use_by_at <= now)
    ).all()
    for d in overdue_pickups:
        active_claim = db.scalar(select(Claim).where(Claim.donation_id == d.id, Claim.status == "ACTIVE"))
        target_orgs = [d.donor_org_id]
        if active_claim is not None:
            active_claim.status = "FAILED"
            active_claim.ended_at = now
            active_claim.end_reason = "Use-by time elapsed before delivery confirmation."
            target_orgs.append(active_claim.ngo_org_id)
            auto_refund_escrow(db, donation_id=d.id, claim_id=active_claim.id, reason="Delivery use-by window elapsed", now=now)
        evt = transition_donation(
            db,
            donation=d,
            to_status="DELIVERY_FAILED",
            actor_user_id=None,
            actor_role="SYSTEM",
            action="DELIVERY_USE_BY_ELAPSED",
            reason="Use-by time elapsed before delivery confirmation.",
            now=now,
            target_org_ids=target_orgs,
        )
        seq_ids.append(evt.sequence_id)
        counts["delivery_failed"] += 1

    # 3. Lapse stale INSPECTION_PASSED back to CLAIMED for reinspection
    lapsed = db.scalars(
        select(Donation).where(
            Donation.status == "INSPECTION_PASSED",
            Donation.inspection_valid_until.is_not(None),
            Donation.inspection_valid_until <= now,
            Donation.pickup_deadline > now,
            Donation.use_by_at > now,
        )
    ).all()
    for d in lapsed:
        insp = db.scalar(
            select(Inspection)
            .where(Inspection.donation_id == d.id, Inspection.voided_at.is_(None))
            .order_by(Inspection.id.desc())
            .limit(1)
        )
        if insp is not None:
            insp.voided_at = now
        fresh_deadline = min(now + timedelta(minutes=settings.claim_grace_min), d.pickup_deadline)
        d.inspection_valid_until = None
        d.claim_deadline = fresh_deadline
        active_claim = db.scalar(select(Claim).where(Claim.donation_id == d.id, Claim.status == "ACTIVE"))
        target_orgs = [d.donor_org_id]
        if active_claim is not None:
            active_claim.claim_deadline = fresh_deadline
            target_orgs.append(active_claim.ngo_org_id)
        evt = transition_donation(
            db,
            donation=d,
            to_status="CLAIMED",
            actor_user_id=None,
            actor_role="SYSTEM",
            action="INSPECTION_LAPSED",
            reason="Inspection validity window lapsed; reinspection required.",
            now=now,
            target_org_ids=target_orgs,
        )
        seq_ids.append(evt.sequence_id)
        counts["lapsed_inspections"] += 1

    # 4. Release timed-out ACTIVE claims & refund escrow
    timed_out_claims = db.scalars(
        select(Claim).where(Claim.status == "ACTIVE", Claim.claim_deadline <= now)
    ).all()
    for claim in timed_out_claims:
        d = db.get(Donation, claim.donation_id)
        if d is None or d.status != "CLAIMED":
            continue
        upd = db.execute(
            update(Claim)
            .where(Claim.id == claim.id, Claim.status == "ACTIVE")
            .values(status="TIMED_OUT", ended_at=now, end_reason="Claim ETA + grace window timed out.")
        )
        if (upd.rowcount or 0) != 1:
            continue
        auto_refund_escrow(db, donation_id=d.id, claim_id=claim.id, reason="Claim deadline elapsed before handover", now=now)
        d.remaining_kg = round(min(d.weight_kg, (d.remaining_kg or 0.0) + (claim.claimed_qty_kg or 0.0)), 3)
        d.claimed_at = None
        d.claim_deadline = None
        evt = transition_donation(
            db,
            donation=d,
            to_status="AVAILABLE",
            actor_user_id=None,
            actor_role="SYSTEM",
            action="CLAIM_TIMEOUT_RELEASED",
            reason="Claim deadline elapsed before inspection; listing returned to AVAILABLE.",
            now=now,
            target_org_ids=[d.donor_org_id, claim.ngo_org_id],
        )
        seq_ids.append(evt.sequence_id)
        append_notification(
            db,
            organization_id=claim.ngo_org_id,
            donation_id=d.id,
            kind="CLAIM_TIMED_OUT",
            title=f"Claim timed out: {d.food_name}",
            body="Claim deadline elapsed before physical inspection completed.",
            created_at=now,
        )
        append_notification(
            db,
            organization_id=d.donor_org_id,
            donation_id=d.id,
            kind="CLAIM_TIMED_OUT",
            title=f"Listing reopened: {d.food_name}",
            body="Previous claim timed out; listing is AVAILABLE again.",
            created_at=now,
        )
        window_start = now - timedelta(hours=settings.claim_cooldown_window_hours)
        recent_timeouts = db.scalar(
            select(func.count(Claim.id)).where(
                Claim.ngo_org_id == claim.ngo_org_id,
                Claim.status == "TIMED_OUT",
                Claim.ended_at >= window_start,
            )
        ) or 0
        if recent_timeouts >= settings.claim_cooldown_timeouts_threshold:
            ngo = db.get(Organization, claim.ngo_org_id)
            if ngo is not None:
                ngo.cooldown_until = now + timedelta(minutes=settings.claim_cooldown_minutes)
        counts["timed_out_claims"] += 1

    counts["purged_pings"] = purge_expired_location_pings(db, now_utc=now)
    db.commit()

    if seq_ids:
        from app.services.event_bus import get_sse_hub

        hub = get_sse_hub()
        for sid in seq_ids:
            hub.publish_wakeup(sid)
    return counts
