"""Pydantic v2 strict schemas (extra='forbid') for Donation lifecycle, pricing, claims, inspections & deliveries."""

from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.ai import AIAnalysisOut


def _validate_price_bounds(
    retail: Decimal | None,
    asking: Decimal | None,
    ocr_mrp: Decimal | None,
) -> None:
    if asking is None:
        return
    if asking < Decimal("0.00"):
        raise ValueError("asking_price cannot be negative.")
    if retail is not None:
        if retail < Decimal("0.00"):
            raise ValueError("retail_price cannot be negative.")
        cap = (retail * Decimal("0.40")).quantize(Decimal("0.01"))
        if asking > cap:
            raise ValueError(f"Asking price Rs {asking} exceeds locked 40% ceiling (max Rs {cap}).")
    if ocr_mrp is not None and ocr_mrp > Decimal("0.00"):
        ocr_cap = (ocr_mrp * Decimal("0.40")).quantize(Decimal("0.01"))
        if asking > ocr_cap:
            raise ValueError(f"Asking price Rs {asking} exceeds 40% of packet MRP Rs {ocr_mrp} (max Rs {ocr_cap}).")


class DonationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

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

    # Hard 0%-40% Dynamic Pricing & Visibility
    retail_price: Decimal = Field(default=Decimal("0.00"), ge=0, le=Decimal("100000.00"))
    asking_price: Decimal = Field(default=Decimal("0.00"), ge=0, le=Decimal("40000.00"))
    ocr_mrp: Decimal | None = Field(default=None, gt=0, le=Decimal("100000.00"))
    currency: Literal["INR"] = "INR"
    visibility: Literal["ngo_only", "all_buyers"] = "all_buyers"
    auto_free_optin: bool = True
    disposal_route: Literal["gaushala", "compost", "disposal"] | None = None

    @model_validator(mode="after")
    def check_price_cap(self) -> "DonationCreate":
        _validate_price_bounds(self.retail_price, self.asking_price, self.ocr_mrp)
        return self


class DonationPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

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
    ingredients: str | None = Field(default=None, max_length=2000)
    manufacturer: str | None = Field(default=None, max_length=160)
    batch_number: str | None = Field(default=None, max_length=80)
    original_expiry_at: datetime | None = None
    packaging_condition: str | None = Field(default=None, min_length=2, max_length=120)
    pickup_address: str | None = Field(default=None, min_length=4, max_length=300)
    pickup_area_hint: str | None = Field(default=None, min_length=2, max_length=120)
    pickup_lat: float | None = Field(default=None, ge=-90, le=90)
    pickup_lng: float | None = Field(default=None, ge=-180, le=180)
    pickup_window_start: datetime | None = None
    pickup_deadline: datetime | None = None
    no_photo_reason: str | None = Field(default=None, max_length=300)
    retail_price: Decimal | None = Field(default=None, ge=0, le=Decimal("100000.00"))
    asking_price: Decimal | None = Field(default=None, ge=0, le=Decimal("40000.00"))
    ocr_mrp: Decimal | None = Field(default=None, gt=0, le=Decimal("100000.00"))
    visibility: Literal["ngo_only", "all_buyers"] | None = None
    auto_free_optin: bool | None = None
    disposal_route: Literal["gaushala", "compost", "disposal"] | None = None


class CancelRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(..., min_length=3, max_length=500)


class ReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["APPROVE", "REJECT"]
    reason: str = Field(..., min_length=3, max_length=500)


class PriceFlagRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(..., min_length=3, max_length=240)


class ClaimRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    eta_minutes: int = Field(..., ge=1, le=300)
    claim_intent: Literal["ngo", "buy_donate", "personal"] = "ngo"
    requested_kg: float | None = Field(default=None, gt=0, le=5000)


class ReleaseRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(..., min_length=3, max_length=500)


class InspectionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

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
    model_config = ConfigDict(extra="forbid")

    code: str = Field(..., min_length=4, max_length=64)


class DeliveryConfirmRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    outcome: Literal["COMPLETED", "DELIVERY_FAILED"]
    received_weight_kg: float | None = Field(default=None, gt=0, le=5000)
    condition_notes: str | None = Field(default=None, max_length=1000)
    failure_reason: str | None = Field(default=None, max_length=500)


class DistributionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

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
    receiver_user_id: int | None = None
    claim_intent: str = "ngo"
    claimed_qty_kg: float = 0.0
    is_paid: bool = False
    unit_price_inr: float = 0.0
    total_amount_inr: float = 0.0
    payment_status: str = "NONE"
    pg_order_id: str | None = None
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
    inspector_user_id: int | None = None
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
    metadata_json: dict[str, object]
    created_at: datetime

    model_config = {"from_attributes": True}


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
    remaining_kg: float = 0.0
    slot_size_kg: float = 1.0
    retail_price: float = 0.0
    asking_price: float = 0.0
    ocr_mrp: float | None = None
    currency: str = "INR"
    visibility: str = "all_buyers"
    routing_mode: str = "bulk_ngo"
    auto_free_optin: bool = True
    decay_stage: int = 0
    disposal_route: str | None = None
    price_flag_count: int = 0
    is_price_flagged: bool = False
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
