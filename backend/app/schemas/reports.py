"""Schemas for dashboard metrics, EOD reports, notifications, and demo controls."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class DashboardSummaryOut(BaseModel):
    rescued_weight_kg: float
    estimated_servings: float
    co2e_avoided_kg: float | None
    inspection_pass_rate: float | None
    rejection_rate: float | None
    median_claim_to_delivery_min: float | None
    active_claims: int
    completed_rescues: int
    ml_status: str
    labels: dict[str, str]


class EODReportRowOut(BaseModel):
    donation_id: int
    food_name: str
    donor_name: str
    ngo_name: str
    status: str
    diet_type: str
    declared_weight_kg: float
    received_weight_kg: float
    anchor_time_local: str
    distributed_area: str | None = None


class EODTotalsOut(BaseModel):
    total_listings: int
    completed_rescues: int
    rejected_listings: int
    total_declared_kg: float
    total_rescued_kg: float
    estimated_servings: float


class EODReportOut(BaseModel):
    date: str
    timezone: str
    rows: list[EODReportRowOut]
    totals: EODTotalsOut


class NotificationOut(BaseModel):
    id: int
    kind: str
    title: str
    body: str
    donation_id: int | None
    read_at: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}


class OrganizationVerifyPatch(BaseModel):
    verified_status: Literal["PENDING", "VERIFIED", "SUSPENDED"]
    fssai_number: str | None = Field(default=None, max_length=32)
    reason: str = Field(..., min_length=3, max_length=300)


class DemoResetRequest(BaseModel):
    confirm: bool


class DemoClockRequest(BaseModel):
    advance_minutes: int | None = Field(default=None, ge=-1440, le=10080)
    offset_minutes: int | None = Field(default=None, ge=-10080, le=10080)
    reset: bool = False
