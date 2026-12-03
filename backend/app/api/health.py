"""Health, readiness, and AI/ML model status endpoints."""

from io import BytesIO
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import desc, select, text
from sqlalchemy.orm import Session

from app.api.deps import AuthContext, get_app_settings, get_auth_context, get_limiter
from app.config import Settings
from app.db.models import Donation, Organization
from app.db.session import get_db
from app.schemas.common import AppError
from app.services.ai_provider import AIProviderCoordinator
from app.services.auth_service import RateLimiter
from app.services.media_service import ALLOWED_IMAGE_FORMATS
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
    verified_ngo_rows = db.scalars(
        select(Organization)
        .where(
            Organization.org_type == "NGO",
            Organization.verified_status == "VERIFIED",
        )
        .order_by(Organization.id.asc())
    ).all()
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
        "verified_ngos_count": len(verified_ngo_rows),
        "verified_ngos": [
            {
                "id": ngo.id,
                "name": ngo.name,
                "area_hint": ngo.area_hint,
                "capacity_kg": ngo.capacity_kg,
                "accepted_diet_types": ngo.accepted_diet_types,
                "operating_hours": ngo.operating_hours_json,
            }
            for ngo in verified_ngo_rows
        ],
        "available_listings": listings,
        "model_status": compute_model_status(settings),
    }


@router.post("/public/photo-check")
async def public_photo_check(
    request: Request,
    file: UploadFile = File(...),
    food_hint: str | None = Form(default=None),
    settings: Settings = Depends(get_app_settings),
    limiter: RateLimiter = Depends(get_limiter),
) -> dict[str, object]:
    """Free stateless advisory food photo scan (EXIF stripped in memory; never certifies safety)."""
    client_ip = request.client.host if request.client else "local"
    limiter.check(f"public_photo:{client_ip}", limit=20, window_seconds=60)

    raw_bytes = await file.read()
    max_bytes = settings.max_upload_mb * 1024 * 1024
    if not raw_bytes:
        raise AppError(status_code=422, code="EMPTY_UPLOAD", message="Uploaded file is empty.")
    if len(raw_bytes) > max_bytes:
        raise AppError(status_code=413, code="FILE_TOO_LARGE", message=f"Image exceeds {settings.max_upload_mb} MB limit.")

    try:
        with Image.open(BytesIO(raw_bytes)) as probe:
            fmt = (probe.format or "").upper()
            probe.verify()
    except (UnidentifiedImageError, OSError, SyntaxError) as exc:
        raise AppError(status_code=422, code="INVALID_IMAGE", message="File is not a valid JPEG, PNG, or WebP image.") from exc

    if fmt not in ALLOWED_IMAGE_FORMATS:
        raise AppError(status_code=422, code="UNSUPPORTED_IMAGE_FORMAT", message="Only JPEG, PNG, and WebP images are supported.")

    ext, _ = ALLOWED_IMAGE_FORMATS[fmt]
    with Image.open(BytesIO(raw_bytes)) as img:
        transposed = ImageOps.exif_transpose(img)
        if fmt == "JPEG" and transposed.mode not in ("RGB", "L"):
            clean = transposed.convert("RGB")
        elif fmt in ("PNG", "WEBP") and transposed.mode not in ("RGB", "RGBA", "L"):
            clean = transposed.convert("RGBA")
        else:
            clean = transposed.copy()
        stripped = Image.frombytes(clean.mode, clean.size, clean.tobytes())
        stripped.thumbnail((1280, 1280), Image.Resampling.LANCZOS)
        out_buf = BytesIO()
        save_kwargs = {"quality": 85} if fmt in ("JPEG", "WEBP") else {"optimize": True}
        stripped.save(out_buf, format=fmt, **save_kwargs)

    coordinator = AIProviderCoordinator(settings)
    result = await coordinator.analyze_bytes(
        image_bytes=out_buf.getvalue(),
        image_format=ext,
        donor_facts={"food_name": (food_hint or "Public uploaded food tray").strip()},
    )
    return {
        "status": result.status,
        "provider": result.provider,
        "model": result.model,
        "food_labels": result.food_labels,
        "short_description": result.short_description,
        "visible_concern_flags": result.visible_concern_flags,
        "requires_human_review": result.requires_human_review,
        "confidence": result.confidence,
        "limitations": result.limitations,
        "exif_stripped": True,
        "advisory_note": (
            "Visual check spotted potential concerns — do not share without manual inspection."
            if result.visible_concern_flags
            else "No visible spoilage spotted in photo. Mandatory physical check by a volunteer is still required before sharing."
        ),
    }
