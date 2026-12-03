"""Health, readiness, and AI/ML model status endpoints."""

from pathlib import Path

from fastapi import APIRouter, Depends
from sqlalchemy import desc, func, select, text
from sqlalchemy.orm import Session

from app.api.deps import AuthContext, get_app_settings, get_auth_context
from app.config import Settings
from app.db.models import Donation, Organization
from app.db.session import get_db
from app.schemas.common import AppError
from app.services.report_service import build_dashboard_summary

router = APIRouter(tags=["system"])


def compute_model_status(settings: Settings) -> dict[str, object]:
    has_gemini = bool(settings.gemini_api_key.strip())
    mode = settings.ai_provider

    if mode == "fallback":
        status = "FALLBACK"
        active_provider = "fallback"
    elif mode == "gemini":
        status = "READY_GEMINI" if has_gemini else "ERROR"
        active_provider = "gemini" if has_gemini else "fallback"
    else:  # auto
        if has_gemini:
            status = "READY_GEMINI"
            active_provider = "gemini"
        else:
            status = "FALLBACK"
            active_provider = "fallback"

    return {
        "status": status,
        "ai_provider_mode": mode,
        "active_provider": active_provider,
        "gemini_configured": has_gemini,
        "gemini_model": settings.gemini_model,
        "ml_status": "ML unavailable: rules-based mode",
        "policy_version": settings.policy_version,
        "demo_mode": settings.demo_mode,
    }


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/ready")
def ready(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, str]:
    try:
        db.execute(text("SELECT 1"))
        upload_dir: Path = settings.upload_path
        upload_dir.mkdir(parents=True, exist_ok=True)
        probe = upload_dir / ".ready_probe"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink(missing_ok=True)
    except Exception as exc:
        raise AppError(status_code=503, code="NOT_READY", message="Database or storage not ready.") from exc
    return {"status": "ready"}


@router.get("/system/model-status")
def system_model_status(
    _auth: AuthContext = Depends(get_auth_context),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, object]:
    return compute_model_status(settings)


@router.get("/public/overview")
def public_overview(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, object]:
    """Sanitized live operational summary for the main landing ledger (zero PII, zero addresses, zero codes)."""
    summary = build_dashboard_summary(db, settings=settings)
    verified_ngos = (
        db.scalar(
            select(func.count(Organization.id)).where(
                Organization.org_type == "NGO",
                Organization.verified_status == "VERIFIED",
            )
        )
        or 0
    )
    available = db.scalars(
        select(Donation)
        .where(Donation.status == "AVAILABLE")
        .order_by(desc(Donation.id))
        .limit(12)
    ).all()
    listings = []
    for d in available:
        org = db.get(Organization, d.donor_org_id)
        listings.append(
            {
                "id": d.id,
                "food_name": d.food_name,
                "category": d.category,
                "diet_type": d.diet_type,
                "storage_form": d.storage_form,
                "weight_kg": d.weight_kg,
                "pickup_area_hint": d.pickup_area_hint,
                "pickup_deadline": d.pickup_deadline.isoformat(),
                "use_by_at": d.use_by_at.isoformat(),
                "has_photo": bool(d.photo_path),
                "donor_org_name": org.name if org else "Verified Donor",
                "status": d.status,
            }
        )
    return {
        "summary": summary,
        "verified_ngos_count": int(verified_ngos),
        "available_listings": listings,
        "model_status": compute_model_status(settings),
    }
