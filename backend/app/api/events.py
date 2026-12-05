"""Server-Sent Events (/events) with Last-Event-ID replay and /notifications endpoints."""

import asyncio
import json

from fastapi import APIRouter, Depends, Header, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.api.deps import AuthContext, get_app_clock, get_app_settings, get_auth_context, verify_csrf
from app.clock import Clock
from app.config import Settings
from app.db.models import Event, Notification
from app.db.session import get_db, get_db_manager
from app.schemas.reports import NotificationOut
from app.services.event_bus import fetch_events_since, get_sse_hub

router = APIRouter(tags=["events"])


@router.get("/events")
async def sse_events(
    request: Request,
    last_event_id: str | None = Header(default=None, alias="Last-Event-ID"),
    since: int | None = Query(default=None),
    settings: Settings = Depends(get_app_settings),
):
    """Stream role- and org-filtered SSE events with Last-Event-ID replay and 15s heartbeat."""
    with get_db_manager().SessionLocal() as db:
        auth = get_auth_context(request=request, db=db, settings=settings)
        role = auth.user.role
        org_id = auth.organization.id
        org_verified = auth.organization.verified_status == "VERIFIED" and auth.organization.is_verified
        demo_mode = settings.demo_mode

        cursor: int | None = None
        if last_event_id and last_event_id.isdigit():
            cursor = int(last_event_id)
        elif since is not None and since >= 0:
            cursor = since
        else:
            cursor = int(db.scalar(select(func.coalesce(func.max(Event.sequence_id), 0))) or 0)

    hub = get_sse_hub()

    async def event_generator():
        nonlocal cursor
        q = hub.subscribe()
        try:
            # Replay missed events immediately
            with get_db_manager().SessionLocal() as db:
                missed = fetch_events_since(
                    db,
                    last_sequence_id=cursor,
                    role=role,
                    org_id=org_id,
                    org_verified=org_verified,
                    demo_mode=demo_mode,
                )
            for evt in missed:
                cursor = evt.sequence_id
                data = json.dumps({"event_type": evt.event_type, "donation_id": evt.donation_id, **evt.payload_json})
                yield f"id: {evt.sequence_id}\nevent: {evt.event_type}\ndata: {data}\n\n"

            while True:
                if await request.is_disconnected():
                    break
                try:
                    await asyncio.wait_for(q.get(), timeout=15.0)
                    with get_db_manager().SessionLocal() as db:
                        new_evts = fetch_events_since(
                            db,
                            last_sequence_id=cursor,
                            role=role,
                            org_id=org_id,
                            org_verified=org_verified,
                            demo_mode=demo_mode,
                        )
                    for evt in new_evts:
                        cursor = evt.sequence_id
                        data = json.dumps({"event_type": evt.event_type, "donation_id": evt.donation_id, **evt.payload_json})
                        yield f"id: {evt.sequence_id}\nevent: {evt.event_type}\ndata: {data}\n\n"
                except TimeoutError:
                    yield ": heartbeat\n\n"
        finally:
            hub.unsubscribe(q)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/notifications", response_model=list[NotificationOut])
def list_notifications(
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> list[Notification]:
    stmt = select(Notification).order_by(desc(Notification.id)).limit(50)
    if auth.user.role == "ADMIN" or (auth.user.role == "DEMO_OPERATOR" and settings.demo_mode):
        return list(db.scalars(stmt).all())
    return list(
        db.scalars(
            stmt.where(
                (Notification.organization_id == auth.organization.id)
                | (Notification.user_id == auth.user.id)
            )
        ).all()
    )


@router.patch("/notifications")
def mark_notifications_read(
    notification_id: int | None = None,
    auth: AuthContext = Depends(verify_csrf),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> dict[str, int]:
    now = clock.now()
    stmt = select(Notification).where(Notification.read_at.is_(None))
    if not (auth.user.role == "ADMIN" or (auth.user.role == "DEMO_OPERATOR" and settings.demo_mode)):
        stmt = stmt.where(
            (Notification.organization_id == auth.organization.id)
            | (Notification.user_id == auth.user.id)
        )
    if notification_id is not None:
        stmt = stmt.where(Notification.id == notification_id)
    rows = db.scalars(stmt).all()
    for n in rows:
        n.read_at = now
    db.commit()
    return {"marked_read": len(rows)}
