"""Append-only security & compliance AuditLog helper (SHA-256 entry sealing)."""

from datetime import datetime
import hashlib
import json
from typing import Any

from sqlalchemy.orm import Session

from app.db.models import AuditLog


def append_security_audit(
    db: Session,
    *,
    event_type: str,
    severity: str = "INFO",
    actor_user_id: int | None = None,
    actor_role: str | None = None,
    target_table: str | None = None,
    target_id: str | int | None = None,
    donation_id: int | None = None,
    details: dict[str, Any] | None = None,
    created_at: datetime,
) -> AuditLog:
    """Append an immutable row to `audit_logs` with a canonical SHA-256 integrity hash."""
    clean_details = details or {}
    canonical = json.dumps(
        {
            "event_type": event_type,
            "severity": severity,
            "actor_user_id": actor_user_id,
            "actor_role": actor_role,
            "target_table": target_table,
            "target_id": str(target_id) if target_id is not None else None,
            "donation_id": donation_id,
            "details": clean_details,
            "created_at": created_at.isoformat(),
        },
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    )
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    row = AuditLog(
        event_type=event_type,
        severity=severity,
        actor_user_id=actor_user_id,
        actor_role=actor_role,
        target_table=target_table,
        target_id=str(target_id) if target_id is not None else None,
        donation_id=donation_id,
        details_json=clean_details,
        entry_sha256=digest,
        created_at=created_at,
    )
    db.add(row)
    return row
