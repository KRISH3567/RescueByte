"""Versioned configuration defaults for RescueByte (PRD §8)."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Centralized RescueByte application and policy configuration."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    policy_version: str = "2026.12.v1"
    app_env: str = "development"
    demo_mode: bool = False
    session_secret: str = "dev-insecure-change-me-in-env-32bytes"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    database_url: str = "sqlite:///./data/rescuebyte.db"
    demo_database_url: str = "sqlite:///./data/rescuebyte_demo.db"
    upload_dir: str = "./uploads"

    # PRD §8 software behavior defaults
    search_radius_km: float = 5.0
    eta_min_minutes: int = 5
    eta_max_minutes: int = 120
    claim_grace_min: int = 10
    min_pickup_lead_min: int = 30
    inspection_valid_min: int = 20
    token_ttl_min: int = 10
    token_max_attempts: int = 5
    claim_cooldown_timeouts_threshold: int = 2
    claim_cooldown_window_hours: int = 24
    claim_cooldown_minutes: int = 60
    max_upload_mb: int = 8
    max_image_dimension_px: int = 1600
    cold_hold_max_c: float = 5.0
    hot_hold_min_c: float | None = 60.0
    kg_per_serving: float = 0.4
    co2e_per_kg: float | None = None
    location_retention_hours: int = 24
    display_timezone: str = "Asia/Kolkata"
    timeout_sweep_interval_seconds: int = 15

    # v2.0 Payment Gateway (Demo Gateway or Razorpay PG Automated) & Security Config
    payment_mode: Literal["demo_gateway", "pg_automated", "mvp_counter_upi"] = "demo_gateway"
    demo_pg_webhook_secret: str = "demo-gateway-webhook-secret-local-only"
    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""
    rescue_pass_hmac_secret: str = "dev-rescue-pass-hmac-secret-32bytes"
    platform_fee_rate: float = 0.06
    turnstile_secret_key: str = ""
    admin_bootstrap_password: str = ""
    trust_proxy_headers: bool = False

    # Cloud Vision AI (FR-03 — Google Gemini API + Offline Fallback)
    ai_provider: Literal["auto", "gemini", "fallback"] = "auto"
    ai_timeout_seconds: float = 15.0
    ai_version: str = "advisory-v1"
    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_api_key: str = Field(default="")

    # Owner Email & Notifications
    owner_email: str = "ks19782008@gmail.com"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_pass: str = ""
    smtp_from: str = ""
    smtp_use_tls: bool = True
    resend_api_key: str = ""
    webhook_alert_url: str = ""

    @property
    def active_database_url(self) -> str:
        return self.demo_database_url if self.demo_mode else self.database_url

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def upload_path(self) -> Path:
        return Path(self.upload_dir)


@lru_cache
def get_settings() -> Settings:
    return Settings()
