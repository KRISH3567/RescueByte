"""Single authoritative state machine for RescueByte Donation lifecycle (PRD §7)."""

from datetime import datetime
from typing import Any

from sqlalchemy.orm import Session

from app.db.models import AuditEvent, Donation, Event
from app.schemas.common import AppError
from app.services.audit_service import append_security_audit
from app.services.event_bus import append_event

ALL_STATES = (
    "DRAFT",
    "PENDING_REVIEW",
    "AVAILABLE",
    "REJECTED",
    "CLAIMED",
    "INSPECTION_PASSED",
    "REJECTED_AT_PICKUP",
    "PICKED_UP",
    "COMPLETED",
    "DELIVERY_FAILED",
    "CANCELLED",
    "EXPIRED",
)

TERMINAL_STATES = frozenset(
    {
        "COMPLETED",
        "REJECTED",
        "REJECTED_AT_PICKUP",
        "DELIVERY_FAILED",
        "CANCELLED",
        "EXPIRED",
    }
)

ALLOWED_TRANSITIONS: dict[str, frozenset[str]] = {
    "DRAFT": frozenset({"PENDING_REVIEW", "CANCELLED", "EXPIRED"}),
    "PENDING_REVIEW": frozenset({"AVAILABLE", "REJECTED", "CANCELLED", "EXPIRED"}),
    "AVAILABLE": frozenset({"PENDING_REVIEW", "CLAIMED", "INSPECTION_PASSED", "REJECTED_AT_PICKUP", "CANCELLED", "EXPIRED"}),
    "CLAIMED": frozenset({"AVAILABLE", "INSPECTION_PASSED", "REJECTED_AT_PICKUP", "CANCELLED", "EXPIRED"}),
    "INSPECTION_PASSED": frozenset(
        {"CLAIMED", "AVAILABLE", "REJECTED_AT_PICKUP", "PICKED_UP", "CANCELLED", "EXPIRED"}
    ),
    "PICKED_UP": frozenset({"COMPLETED", "DELIVERY_FAILED"}),
    "REJECTED": frozenset(),
    "REJECTED_AT_PICKUP": frozenset(),
    "COMPLETED": frozenset(),
    "DELIVERY_FAILED": frozenset(),
    "CANCELLED": frozenset(),
    "EXPIRED": frozenset(),
}


def can_transition(from_status: str, to_status: str) -> bool:
    return to_status in ALLOWED_TRANSITIONS.get(from_status, frozenset())


def transition_donation(
    db: Session,
    *,
    donation: Donation,
    to_status: str,
    actor_user_id: int | None,
    actor_role: str,
    action: str,
    reason: str,
    now: datetime,
    target_roles: list[str] | None = None,
    target_org_ids: list[int] | None = None,
    metadata: dict[str, Any] | None = None,
) -> Event:
    """Validate and apply a Donation transition + AuditEvent + Event in one DB transaction."""
    from_status = donation.status
    if not can_transition(from_status, to_status):
        raise AppError(
            status_code=409,
            code="INVALID_STATE_TRANSITION",
            message=f"Cannot transition donation from {from_status} to {to_status}.",
        )

    donation.status = to_status
    donation.version += 1
    donation.updated_at = now

    audit = AuditEvent(
        donation_id=donation.id,
        actor_user_id=actor_user_id,
        actor_role=actor_role,
        action=action,
        old_state=from_status,
        new_state=to_status,
        reason=reason,
        metadata_json=metadata or {},
        created_at=now,
    )
    db.add(audit)
    append_security_audit(
        db,
        event_type=action,
        severity="WARN" if to_status in ("REJECTED", "REJECTED_AT_PICKUP", "DELIVERY_FAILED") else "INFO",
        actor_user_id=actor_user_id,
        actor_role=actor_role,
        target_table="donations",
        target_id=donation.id,
        donation_id=donation.id,
        details={"old_state": from_status, "new_state": to_status, "reason": reason, **(metadata or {})},
        created_at=now,
    )

    resolved_org_ids = target_org_ids if target_org_ids is not None else [donation.donor_org_id]
    evt = append_event(
        db,
        event_type=f"DONATION_{to_status}",
        donation_id=donation.id,
        target_roles=target_roles if target_roles is not None else ["DONOR", "NGO_COORDINATOR", "RECEIVER", "ADMIN"],
        target_org_ids=resolved_org_ids,
        payload={
            "donation_id": donation.id,
            "old_state": from_status,
            "new_state": to_status,
            "action": action,
            "food_name": donation.food_name,
            "area_hint": donation.pickup_area_hint,
            "weight_kg": donation.weight_kg,
            "version": donation.version,
            "occurred_at": now.isoformat(),
        },
        created_at=now,
    )
    return evt
