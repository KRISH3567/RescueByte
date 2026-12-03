"""Deterministic CPU-only eligibility rules engine (PRD FR-04)."""

from dataclasses import dataclass
from datetime import datetime, timedelta

from app.config import Settings
from app.db.models import Donation
from app.schemas.ai import AIAnalysisResult
from app.schemas.common import AppError


@dataclass
class RuleEvaluation:
    outcome: str  # AUTO_PASS | HOLD_REVIEW | REJECT
    rule_ids: list[str]
    reason: str


def validate_donation_facts(donation: Donation) -> None:
    """Enforce FR-02 required fields and timestamp ordering before submission."""
    errors: dict[str, list[str]] = {}

    if donation.weight_kg <= 0:
        errors.setdefault("weight_kg", []).append("Weight must be greater than 0 kg.")
    if not donation.temperature_unknown and donation.temperature_c is None:
        errors.setdefault("temperature_c", []).append("Enter temperature in °C or mark unknown.")
    if donation.storage_form == "PACKAGED":
        for field in ("ingredients", "manufacturer", "batch_number"):
            if not getattr(donation, field):
                errors.setdefault(field, []).append(f"{field.replace('_', ' ').title()} is required for packaged food.")
        if donation.original_expiry_at is None:
            errors.setdefault("original_expiry_at", []).append("Original expiry time is required for packaged food.")

    if donation.prepared_at > donation.use_by_at:
        errors.setdefault("use_by_at", []).append("Use-by time cannot be earlier than preparation time.")
    if donation.pickup_window_start >= donation.pickup_deadline:
        errors.setdefault("pickup_deadline", []).append("Pickup deadline must be after pickup window start.")
    if donation.pickup_deadline > donation.use_by_at:
        errors.setdefault("pickup_deadline", []).append("Pickup deadline must not be later than use-by time.")

    if not donation.photo_path and not (donation.no_photo_reason and donation.no_photo_reason.strip()):
        errors.setdefault("photo", []).append("Upload a food photo or provide a written reason for missing photo.")

    if errors:
        raise AppError(
            status_code=422,
            code="LISTING_VALIDATION_FAILED",
            message="Listing cannot be submitted until required facts and timestamps are valid.",
            field_errors=errors,
        )


def evaluate_eligibility(
    donation: Donation,
    *,
    ai_result: AIAnalysisResult | None,
    now: datetime,
    settings: Settings,
) -> RuleEvaluation:
    """Apply deterministic eligibility rules; AI can add a hold but never remove one."""
    if donation.use_by_at <= now or donation.pickup_deadline <= now:
        return RuleEvaluation(
            outcome="REJECT",
            rule_ids=["R-EXPIRED-HARD"],
            reason="Use-by time or pickup deadline has already passed.",
        )

    hold_rules: list[str] = []
    reasons: list[str] = []

    if donation.temperature_unknown or donation.temperature_c is None:
        hold_rules.append("R-TEMP-UNKNOWN")
        reasons.append("Temperature marked unknown.")
    elif donation.storage_method == "cold" and donation.temperature_c > settings.cold_hold_max_c:
        hold_rules.append("R-COLD-HOLD-EXCEEDED")
        reasons.append(f"Cold-held temperature {donation.temperature_c}°C exceeds {settings.cold_hold_max_c}°C limit.")
    elif donation.storage_method == "hot":
        if settings.hot_hold_min_c is None or donation.temperature_c < settings.hot_hold_min_c:
            hold_rules.append("R-HOT-HOLD-UNCONFIGURED")
            reasons.append("Hot-held food requires admin review (no hot-holding threshold configured).")

    if not donation.photo_path:
        hold_rules.append("R-NO-PHOTO")
        reasons.append("No food photo attached; written reason provided.")

    lead_minutes = (donation.pickup_deadline - now).total_seconds() / 60.0
    if lead_minutes < settings.min_pickup_lead_min:
        hold_rules.append("R-LEAD-TIME-LOW")
        reasons.append(f"Pickup lead time ({int(lead_minutes)} min) is below {settings.min_pickup_lead_min} min.")

    # AI advisory hold: only live AI flags/low-confidence/mismatch trigger R-AI-CONCERN.
    # When AI is in FALLBACK ("No visual analysis performed"), deterministic rules still decide.
    if ai_result is not None and ai_result.status in ("READY_BEDROCK", "READY_GEMINI"):
        low_conf = ai_result.confidence is not None and ai_result.confidence < 0.65
        if ai_result.visible_concern_flags or low_conf or ai_result.requires_human_review:
            hold_rules.append("R-AI-CONCERN")
            detail = ", ".join(ai_result.visible_concern_flags) if ai_result.visible_concern_flags else "AI flagged for review"
            reasons.append(f"AI advisory hold ({ai_result.provider}): {detail}.")

    if hold_rules:
        return RuleEvaluation(
            outcome="HOLD_REVIEW",
            rule_ids=hold_rules,
            reason=" ".join(reasons),
        )

    return RuleEvaluation(
        outcome="AUTO_PASS",
        rule_ids=["R-ALL-PASS"],
        reason="All deterministic eligibility rules passed.",
    )
