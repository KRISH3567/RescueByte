"""Health, readiness, and AI/ML model status endpoints."""

from pathlib import Path

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.deps import AuthContext, get_app_settings, get_auth_context
from app.config import Settings
from app.db.session import get_db
from app.schemas.common import AppError

router = APIRouter(tags=["system"])


def compute_model_status(settings: Settings) -> dict[str, object]:
    has_bedrock = bool(
        settings.aws_bearer_token_bedrock.strip()
        or (settings.aws_access_key_id.strip() and settings.aws_secret_access_key.strip())
    )
    has_gemini = bool(settings.gemini_api_key.strip())
    mode = settings.ai_provider

    if mode == "fallback":
        status = "FALLBACK"
        active_provider = "fallback"
    elif mode == "bedrock":
        status = "READY_BEDROCK" if has_bedrock else "ERROR"
        active_provider = "bedrock" if has_bedrock else "fallback"
    elif mode == "gemini":
        status = "READY_GEMINI" if has_gemini else "ERROR"
        active_provider = "gemini" if has_gemini else "fallback"
    else:  # auto
        if has_bedrock:
            status = "READY_BEDROCK"
            active_provider = "bedrock"
        elif has_gemini:
            status = "READY_GEMINI"
            active_provider = "gemini"
        else:
            status = "FALLBACK"
            active_provider = "fallback"

    return {
        "status": status,
        "ai_provider_mode": mode,
        "active_provider": active_provider,
        "bedrock_configured": has_bedrock,
        "bedrock_model": settings.bedrock_model_id,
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
