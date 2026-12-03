"""Pydantic schemas for Dual Cloud Vision AI (advisory only, never safe_to_eat)."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class AIAnalysisResult(BaseModel):
    status: Literal["READY_BEDROCK", "READY_GEMINI", "FALLBACK", "ERROR"]
    provider: str
    model: str
    version: str
    food_labels: list[str] = Field(default_factory=list)
    short_description: str
    visible_concern_flags: list[str] = Field(default_factory=list)
    requires_human_review: bool = True
    confidence: float | None = None
    processing_ms: int = 0
    limitations: str = (
        "Advisory visual summary only. Photos cannot verify microbiological safety; physical inspection is mandatory."
    )


class AIAnalysisOut(AIAnalysisResult):
    id: int
    donation_id: int
    created_at: datetime
