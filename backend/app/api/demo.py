"""Demo-mode-only clock shift and confirmed seed reset routes."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import AuthContext, get_app_clock, get_app_settings, require_roles_csrf
from app.clock import Clock
from app.config import Settings
from app.db.seed import seed_demo_data
from app.db.session import get_db
from app.schemas.common import AppError
from app.schemas.reports import DemoClockRequest, DemoResetRequest
from app.services.claim_service import run_timeout_sweep

router = APIRouter(prefix="/demo", tags=["demo"])


def _require_demo_mode(settings: Settings) -> None:
    if not settings.demo_mode:
        raise AppError(status_code=403, code="DEMO_DISABLED", message="Demo endpoints are disabled outside demo mode.")


@router.post("/reset")
def demo_reset(
    body: DemoResetRequest,
    _auth: AuthContext = Depends(require_roles_csrf("DEMO_OPERATOR", "ADMIN")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> dict[str, object]:
    _require_demo_mode(settings)
    if not body.confirm:
        raise AppError(status_code=422, code="CONFIRM_REQUIRED", message="Explicit confirmation is required to reset demo data.")
    clock.reset()
    counts = seed_demo_data(db, clock=clock, settings=settings, force_reset=True)
    return {"reset": True, "counts": counts, "server_time_utc": clock.now().isoformat()}


@router.post("/clock")
def demo_clock(
    body: DemoClockRequest,
    _auth: AuthContext = Depends(require_roles_csrf("DEMO_OPERATOR", "ADMIN")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> dict[str, object]:
    _require_demo_mode(settings)
    if body.reset:
        clock.reset()
    elif body.offset_minutes is not None:
        clock.set_offset_minutes(body.offset_minutes)
    elif body.advance_minutes is not None:
        clock.advance_minutes(body.advance_minutes)
    now = clock.now()
    sweep = run_timeout_sweep(db, now=now, settings=settings)
    return {
        "server_time_utc": now.isoformat(),
        "clock_offset_minutes": clock.offset_minutes(),
        "sweep": sweep,
    }
