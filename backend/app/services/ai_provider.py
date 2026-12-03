"""Dual Cloud Vision AI layer: Amazon Bedrock Nova 2 Lite -> Google Gemini -> Offline Fallback."""

from abc import ABC, abstractmethod
import asyncio
import json
import logging
import os
from pathlib import Path
import time
from typing import Any

import boto3
from botocore.config import Config as BotoConfig
from google import genai
from google.genai import types as genai_types

from app.config import Settings
from app.schemas.ai import AIAnalysisResult

logger = logging.getLogger("rescuebyte.ai")

ADVISORY_SYSTEM_PROMPT = (
    "You are an advisory visual food-inspection assistant for RescueByte. "
    "Analyze the food photo alongside the donor's declared facts. "
    "Return ONLY valid JSON with keys: "
    "food_labels (list of short strings), "
    "short_description (one plain sentence), "
    "visible_concern_flags (list of short concern strings, empty if none, e.g. 'damaged packaging', "
    "'visible discoloration', 'mismatch with donor facts'), "
    "requires_human_review (boolean: true if any concern or mismatch exists), "
    "confidence (number 0.0 to 1.0). "
    "CRITICAL RULE: Never output 'safe_to_eat', 'safe', or any food-safety approval verdict."
)


def _parse_advisory_json(raw_text: str) -> dict[str, Any]:
    text = raw_text.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].startswith("```"):
            lines = lines[:-1]
        text = "\n".join(lines).strip()
    parsed = json.loads(text)
    if not isinstance(parsed, dict):
        raise ValueError("AI output must be a JSON object.")
    parsed.pop("safe_to_eat", None)
    return parsed


def _build_user_prompt(donor_facts: dict[str, Any]) -> str:
    return (
        "Donor-declared facts (for cross-check only; visual evidence is advisory):\n"
        f"- Food name: {donor_facts.get('food_name', '')}\n"
        f"- Category: {donor_facts.get('category', '')}\n"
        f"- Storage form: {donor_facts.get('storage_form', '')}\n"
        f"- Packaging condition: {donor_facts.get('packaging_condition', '')}\n"
        "Respond with JSON only."
    )


class AIProvider(ABC):
    name: str

    @abstractmethod
    def analyze_sync(self, image_bytes: bytes, image_format: str, donor_facts: dict[str, Any]) -> AIAnalysisResult:
        """Run synchronous vision inference (executed off FastAPI event loop)."""


class FallbackProvider(AIProvider):
    name = "fallback"

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def analyze_sync(self, image_bytes: bytes, image_format: str, donor_facts: dict[str, Any]) -> AIAnalysisResult:
        return AIAnalysisResult(
            status="FALLBACK",
            provider="fallback",
            model="none",
            version=self.settings.ai_version,
            food_labels=[],
            short_description="No visual analysis performed",
            visible_concern_flags=[],
            requires_human_review=True,
            confidence=None,
            processing_ms=0,
            limitations=(
                "No visual analysis performed (cloud vision offline or unconfigured). "
                "Deterministic rules and physical human inspection decide eligibility."
            ),
        )


class BedrockVisionProvider(AIProvider):
    name = "bedrock"

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def is_configured(self) -> bool:
        return bool(
            self.settings.aws_bearer_token_bedrock.strip()
            or (self.settings.aws_access_key_id.strip() and self.settings.aws_secret_access_key.strip())
        )

    def _create_client(self):
        # Explicitly export Bedrock API bearer token from .env into os.environ before boto3.client()
        if self.settings.aws_bearer_token_bedrock.strip():
            os.environ["AWS_BEARER_TOKEN_BEDROCK"] = self.settings.aws_bearer_token_bedrock.strip()
        if self.settings.aws_access_key_id.strip() and self.settings.aws_secret_access_key.strip():
            os.environ["AWS_ACCESS_KEY_ID"] = self.settings.aws_access_key_id.strip()
            os.environ["AWS_SECRET_ACCESS_KEY"] = self.settings.aws_secret_access_key.strip()
        boto_cfg = BotoConfig(
            read_timeout=int(self.settings.ai_timeout_seconds),
            connect_timeout=4,
            retries={"max_attempts": 1},
        )
        return boto3.client("bedrock-runtime", region_name=self.settings.aws_region, config=boto_cfg)

    def analyze_sync(self, image_bytes: bytes, image_format: str, donor_facts: dict[str, Any]) -> AIAnalysisResult:
        if not self.is_configured():
            raise RuntimeError("Bedrock credentials not configured")
        t0 = time.monotonic()
        client = self._create_client()
        fmt = "jpeg" if image_format.lower() in ("jpg", "jpeg") else image_format.lower()
        response = client.converse(
            modelId=self.settings.bedrock_model_id,
            system=[{"text": ADVISORY_SYSTEM_PROMPT}],
            messages=[
                {
                    "role": "user",
                    "content": [
                        {"text": _build_user_prompt(donor_facts)},
                        {"image": {"format": fmt, "source": {"bytes": image_bytes}}},
                    ],
                }
            ],
            inferenceConfig={"maxTokens": 450},
        )
        content_blocks = response.get("output", {}).get("message", {}).get("content", [])
        raw_text = "".join(b.get("text", "") for b in content_blocks if isinstance(b, dict))
        parsed = _parse_advisory_json(raw_text)
        flags = [str(x) for x in parsed.get("visible_concern_flags", [])]
        elapsed_ms = int((time.monotonic() - t0) * 1000)
        return AIAnalysisResult(
            status="READY_BEDROCK",
            provider="bedrock",
            model=self.settings.bedrock_model_id,
            version=self.settings.ai_version,
            food_labels=[str(x) for x in parsed.get("food_labels", [])][:10],
            short_description=str(parsed.get("short_description", "Visual advisory summary generated.")),
            visible_concern_flags=flags,
            requires_human_review=bool(parsed.get("requires_human_review", bool(flags))),
            confidence=float(parsed["confidence"]) if parsed.get("confidence") is not None else None,
            processing_ms=elapsed_ms,
        )


class GeminiVisionProvider(AIProvider):
    name = "gemini"

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def is_configured(self) -> bool:
        return bool(self.settings.gemini_api_key.strip())

    def _create_client(self):
        return genai.Client(api_key=self.settings.gemini_api_key.strip())

    def analyze_sync(self, image_bytes: bytes, image_format: str, donor_facts: dict[str, Any]) -> AIAnalysisResult:
        if not self.is_configured():
            raise RuntimeError("Gemini API key not configured")
        t0 = time.monotonic()
        client = self._create_client()
        mime = "image/jpeg" if image_format.lower() in ("jpg", "jpeg") else f"image/{image_format.lower()}"
        # Omit temperature parameter for Gemini 3.x compatibility
        config = genai_types.GenerateContentConfig(
            system_instruction=ADVISORY_SYSTEM_PROMPT,
            response_mime_type="application/json",
        )
        response = client.models.generate_content(
            model=self.settings.gemini_model,
            contents=[
                _build_user_prompt(donor_facts),
                genai_types.Part.from_bytes(data=image_bytes, mime_type=mime),
            ],
            config=config,
        )
        raw_text = response.text or ""
        parsed = _parse_advisory_json(raw_text)
        flags = [str(x) for x in parsed.get("visible_concern_flags", [])]
        elapsed_ms = int((time.monotonic() - t0) * 1000)
        return AIAnalysisResult(
            status="READY_GEMINI",
            provider="gemini",
            model=self.settings.gemini_model,
            version=self.settings.ai_version,
            food_labels=[str(x) for x in parsed.get("food_labels", [])][:10],
            short_description=str(parsed.get("short_description", "Visual advisory summary generated.")),
            visible_concern_flags=flags,
            requires_human_review=bool(parsed.get("requires_human_review", bool(flags))),
            confidence=float(parsed["confidence"]) if parsed.get("confidence") is not None else None,
            processing_ms=elapsed_ms,
        )


class AIProviderCoordinator:
    """Routes visual analysis across Bedrock -> Gemini -> Fallback off the event loop."""

    def __init__(
        self,
        settings: Settings,
        *,
        bedrock: BedrockVisionProvider | None = None,
        gemini: GeminiVisionProvider | None = None,
        fallback: FallbackProvider | None = None,
    ) -> None:
        self.settings = settings
        self.bedrock = bedrock or BedrockVisionProvider(settings)
        self.gemini = gemini or GeminiVisionProvider(settings)
        self.fallback = fallback or FallbackProvider(settings)

    def _provider_chain(self) -> list[AIProvider]:
        mode = self.settings.ai_provider
        if mode == "fallback":
            return [self.fallback]
        if mode == "bedrock":
            return [self.bedrock, self.fallback]
        if mode == "gemini":
            return [self.gemini, self.fallback]
        return [self.bedrock, self.gemini, self.fallback]

    async def analyze_photo(
        self,
        *,
        image_path: Path | None,
        donor_facts: dict[str, Any],
    ) -> AIAnalysisResult:
        if image_path is None or not image_path.is_file():
            return self.fallback.analyze_sync(b"", "jpeg", donor_facts)

        image_bytes = image_path.read_bytes()
        ext = image_path.suffix.lstrip(".").lower() or "jpeg"

        for provider in self._provider_chain():
            if isinstance(provider, FallbackProvider):
                return provider.analyze_sync(image_bytes, ext, donor_facts)
            try:
                return await asyncio.wait_for(
                    asyncio.to_thread(provider.analyze_sync, image_bytes, ext, donor_facts),
                    timeout=self.settings.ai_timeout_seconds,
                )
            except Exception as exc:
                logger.warning("AI provider %s failed/timed out, failing over: %s", provider.name, exc)
                continue

        return self.fallback.analyze_sync(image_bytes, ext, donor_facts)
