"""Pydantic schemas for Donation lifecycle, reviews, claims, inspections, and deliveries."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.ai import AIAnalysisOut


class DonationCreate(BaseModel):
    food_name: str = Field(..., min_length=2, max_length=160)
    category: str = Field(..., min_length=2, max_length=80)
    diet_type: Literal["vegetarian", "non-vegetarian", "egg", "vegan"]
    storage_form: Literal["PACKAGED", "PREPARED"]
    prepared_at: datetime
    use_by_at: datetime
    storage_method: Literal["cold", "hot", "ambient"]
    temperature_c: float | None = None
    temperature_unknown: bool = False
    weight_kg: float = Field(..., gt=0, le=5000)
    allergens: str = Field(..., min_length=1, max_length=240)
    ingredients: str | None = Field(default=None, max_length=2000)
    manufacturer: str | None = Field(default=None, max_length=160)
    batch_number: str | None = Field(default=None, max_length=80)
    original_expiry_at: datetime | None = None
    packaging_condition: str = Field(..., min_length=2, max_length=120)
    pickup_address: str = Field(..., min_length=4, max_length=300)
    pickup_area_hint: str = Field(..., min_length=2, max_length=120)
    pickup_lat: float = Field(..., ge=-90, le=90)
    pickup_lng: float = Field(..., ge=-180, le=180)
    pickup_window_start: datetime
    pickup_deadline: datetime
    no_photo_reason: str | None = Field(default=None, max_length=300)


class DonationPatch(BaseModel):
    food_name: str | None = Field(default=None, min_length=2, max_length=160)
    category: str | None = Field(default=None, min_length=2, max_length=80)
    diet_type: Literal["vegetarian", "non-vegetarian", "egg", "vegan"] | None = None
    storage_form: Literal["PACKAGED", "PREPARED"] | None = None
    prepared_at: datetime | None = None
    use_by_at: datetime | None = None
    storage_method: Literal["cold", "hot", "ambient"] | None = None
    temperature_c: float | None = None
    temperature_unknown: bool | None = None
    weight_kg: float | None = Field(default=None, gt=0, le=5000)
    allergens: str | None = Field(default=None, min_length=1, max_length=240)
    ingredients: str | None = None
    manufacturer: str | None = None
    batch_number: str | None = None
    original_expiry_at: datetime | None = None
    packaging_condition: str | None = Field(default=None, min_length=2, max_length=120)
    pickup_address: str | None = Field(default=None, min_length=4, max_length=300)
    pickup_area_hint: str | None = Field(default=None, min_length=2, max_length=120)
    pickup_lat: float | None = Field(default=None, ge=-90, le=90)
    pickup_lng: float | None = Field(default=None, ge=-180, le=180)
    pickup_window_start: datetime | None = None
    pickup_deadline: datetime | None = None
    no_photo_reason: str | None = Field(default=None, max_length=300)


class CancelRequest(BaseModel):
    reason: str = Field(..., min_length=3, max_length=500)


class ReviewRequest(BaseModel):
    decision: Literal["APPROVE", "REJECT"]
    reason: str = Field(..., min_length=3, max_length=500)


class ClaimRequest(BaseModel):
    eta_minutes: int = Field(..., ge=1, le=300)


class ReleaseRequest(BaseModel):
    reason: str = Field(..., min_length=3, max_length=500)


class AssignVolunteerRequest(BaseModel):
    volunteer_user_id: int


class LocationPingRequest(BaseModel):
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    consent_granted: bool


class InspectionRequest(BaseModel):
    visual_ok: bool
    odour_ok: bool
    packaging_handling_ok: bool
    label_complete_ok: bool
    temperature_c: float | None = None
    temperature_ok: bool
    measured_weight_kg: float = Field(..., gt=0, le=5000)
    fit_decision: Literal["FIT_TO_EAT", "UNFIT_REJECT"]
    notes: str = Field(..., min_length=2, max_length=1000)


class HandoverVerifyRequest(BaseModel):
    code: str = Field(..., min_length=4, max_length=32)


class DeliveryConfirmRequest(BaseModel):
    outcome: Literal["COMPLETED", "DELIVERY_FAILED"]
    received_weight_kg: float | None = Field(default=None, gt=0, le=5000)
    condition_notes: str | None = Field(default=None, max_length=1000)
    failure_reason: str | None = Field(default=None, max_length=500)


class DistributionRequest(BaseModel):
    distributed_qty_kg: float = Field(..., gt=0, le=5000)
    distribution_area: str = Field(..., min_length=2, max_length=200)
    distributed_at: datetime


class ReviewDecisionOut(BaseModel):
    id: int
    policy_version: str
    decision: str
    rule_ids: list[str]
    reason: str
    reviewer_user_id: int | None
    created_at: datetime


class ClaimOut(BaseModel):
    id: int
    ngo_org_id: int
    ngo_name: str
    claimed_by_user_id: int
    assigned_volunteer_id: int | None
    assigned_volunteer_name: str | None = None
    eta_minutes: int
    status: str
    claimed_at: datetime
    claim_deadline: datetime
    arrived_at: datetime | None
    ended_at: datetime | None
    end_reason: str | None


class InspectionOut(BaseModel):
    id: int
    volunteer_user_id: int
    visual_ok: bool
    odour_ok: bool
    packaging_handling_ok: bool
    label_complete_ok: bool
    temperature_c: float | None
    temperature_ok: bool
    measured_weight_kg: float
    fit_decision: str
    notes: str
    has_evidence_photo: bool
    valid_until: datetime | None
    voided_at: datetime | None
    created_at: datetime


class DeliveryOut(BaseModel):
    id: int
    outcome: str
    received_weight_kg: float | None
    condition_notes: str | None
    failure_reason: str | None
    distributed_qty_kg: float | None
    distribution_area: str | None
    distributed_at: datetime | None
    created_at: datetime


class AuditEventOut(BaseModel):
    id: int
    donation_id: int | None
    actor_user_id: int | None
    actor_role: str
    action: str
    old_state: str | None
    new_state: str | None
    reason: str | None
    metadata_json: dict
    created_at: datetime


class DonationOut(BaseModel):
    id: int
    donor_org_id: int
    donor_org_name: str
    created_by_user_id: int
    status: str
    version: int
    food_name: str
    category: str
    diet_type: str
    storage_form: str
    prepared_at: datetime
    use_by_at: datetime
    storage_method: str
    temperature_c: float | None
    temperature_unknown: bool
    weight_kg: float
    allergens: str
    ingredients: str | None
    manufacturer: str | None
    batch_number: str | None
    original_expiry_at: datetime | None
    packaging_condition: str
    pickup_address: str | None
    pickup_area_hint: str
    pickup_lat: float
    pickup_lng: float
    distance_km: float | None = None
    pickup_window_start: datetime
    pickup_deadline: datetime
    has_photo: bool
    no_photo_reason: str | None
    facts_locked_at: datetime | None
    submitted_at: datetime | None
    claimed_at: datetime | None
    claim_deadline: datetime | None
    inspected_at: datetime | None
    inspection_valid_until: datetime | None
    picked_up_at: datetime | None
    delivered_at: datetime | None
    created_at: datetime
    updated_at: datetime
    latest_review: ReviewDecisionOut | None = None
    latest_ai_analysis: AIAnalysisOut | None = None
    active_claim: ClaimOut | None = None
    latest_inspection: InspectionOut | None = None
    delivery: DeliveryOut | None = None
