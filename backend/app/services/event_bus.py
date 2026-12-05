"""In-transaction event log writer and in-memory asyncio fan-out for SSE."""

import asyncio
from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import Event, Notification


class SSEHub:
    """Thread-safe / loop-aware pub-sub wakeups for active SSE listeners."""

    def __init__(self) -> None:
        self._subscribers: set[asyncio.Queue[int]] = set()

    def subscribe(self) -> asyncio.Queue[int]:
        q: asyncio.Queue[int] = asyncio.Queue(maxsize=256)
        self._subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue[int]) -> None:
        self._subscribers.discard(q)

    def publish_wakeup(self, sequence_id: int) -> None:
        for q in list(self._subscribers):
            try:
                q.put_nowait(sequence_id)
            except asyncio.QueueFull:
                pass


_sse_hub = SSEHub()


def get_sse_hub() -> SSEHub:
    return _sse_hub


def append_event(
    db: Session,
    *,
    event_type: str,
    donation_id: int | None,
    target_roles: list[str],
    target_org_ids: list[int],
    payload: dict[str, Any],
    created_at: datetime,
) -> Event:
    """Append a sanitized event row inside the caller's DB transaction.
    Never include exact pickup_address or handover codes in payload.
    """
    sanitized = {
        k: v
        for k, v in payload.items()
        if k not in {"pickup_address", "address", "pickup_code", "code", "raw_code"}
    }
    evt = Event(
        event_type=event_type,
        donation_id=donation_id,
        target_roles_json=target_roles,
        target_org_ids_json=target_org_ids,
        payload_json=sanitized,
        created_at=created_at,
    )
    db.add(evt)
    return evt


def append_notification(
    db: Session,
    *,
    organization_id: int | None,
    user_id: int | None = None,
    donation_id: int | None,
    kind: str,
    title: str,
    body: str,
    created_at: datetime,
) -> Notification:
    notif = Notification(
        user_id=user_id,
        organization_id=organization_id,
        donation_id=donation_id,
        kind=kind,
        title=title,
        body=body,
        created_at=created_at,
    )
    db.add(notif)
    return notif


def event_visible_to(event: Event, *, role: str, org_id: int, org_verified: bool, demo_mode: bool = False) -> bool:
    """Strict server-side role & organization audience filter (FR-10)."""
    if role == "ADMIN" or (role == "DEMO_OPERATOR" and demo_mode):
        return True
    if not org_verified:
        return False
    roles = event.target_roles_json or []
    org_ids = event.target_org_ids_json or []
    if roles and role not in roles:
        return False
    if not org_ids or org_id not in org_ids:
        return False
    return True


def fetch_events_since(
    db: Session,
    *,
    last_sequence_id: int,
    role: str,
    org_id: int,
    org_verified: bool,
    demo_mode: bool = False,
    limit: int = 100,
) -> list[Event]:
    rows = db.scalars(
        select(Event)
        .where(Event.sequence_id > last_sequence_id)
        .order_by(Event.sequence_id.asc())
        .limit(limit)
    ).all()
    return [
        e
        for e in rows
        if event_visible_to(e, role=role, org_id=org_id, org_verified=org_verified, demo_mode=demo_mode)
    ]
