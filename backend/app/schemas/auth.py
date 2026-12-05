"""Authentication and organization schemas (strict v2.0 extra='forbid')."""

from datetime import datetime
import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=200)


class DemoSwitchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = Field(..., min_length=3, max_length=255)


class DonorRegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    account_subtype: Literal["shop_hotel", "home_donor"] = "shop_hotel"
    shop_name: str = Field(..., min_length=2, max_length=160)
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=8, max_length=200)
    area_hint: str = Field(..., min_length=2, max_length=120)
    address: str = Field(..., min_length=5, max_length=300)
    proof_reference: str = Field(..., min_length=3, max_length=64)
    accepted_terms: bool = False
    latitude: float = Field(default=12.9716, ge=-90, le=90)
    longitude: float = Field(default=77.5946, ge=-180, le=180)

    @model_validator(mode="after")
    def validate_commercial_fssai_and_terms(self) -> "DonorRegisterRequest":
        if not self.accepted_terms:
            raise ValueError("Commercial donors must accept RescueByte food-safety Terms & Liability indemnity.")
        if self.account_subtype == "shop_hotel":
            cleaned = re.sub(r"[\s-]+", "", self.proof_reference.strip())
            if not (re.fullmatch(r"\d{14}", cleaned) or self.proof_reference.strip().upper().startswith("FSSAI-")):
                raise ValueError("Shop/Hotel donors must enter a valid 14-digit FSSAI license number.")
        return self


class ReceiverRegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    account_subtype: Literal["verified_ngo", "buy_and_donate", "individual_buyer"] = "verified_ngo"
    organization_name: str = Field(..., min_length=2, max_length=160)
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=8, max_length=200)
    area_hint: str = Field(..., min_length=2, max_length=120)
    address: str = Field(..., min_length=5, max_length=300)
    registration_ref: str = Field(default="PERSONAL-BUYER", min_length=3, max_length=64)
    accepted_terms: bool = False
    capacity_kg: float = Field(default=40.0, gt=0, le=5000)
    latitude: float = Field(default=12.9784, ge=-90, le=90)
    longitude: float = Field(default=77.6105, ge=-180, le=180)

    @model_validator(mode="after")
    def validate_receiver_terms(self) -> "ReceiverRegisterRequest":
        if not self.accepted_terms:
            raise ValueError("Receivers must accept RescueByte Terms, Privacy Policy, and food-inspection rules.")
        return self


class NgoRegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ngo_name: str = Field(..., min_length=2, max_length=160)
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=8, max_length=200)
    area_hint: str = Field(..., min_length=2, max_length=120)
    address: str = Field(..., min_length=5, max_length=300)
    registration_ref: str = Field(..., min_length=3, max_length=64)
    accepted_terms: bool = False
    capacity_kg: float = Field(default=60.0, gt=0, le=5000)
    latitude: float = Field(default=12.9784, ge=-90, le=90)
    longitude: float = Field(default=77.6105, ge=-180, le=180)

    @model_validator(mode="after")
    def validate_ngo_terms(self) -> "NgoRegisterRequest":
        if not self.accepted_terms:
            raise ValueError("NGOs must accept RescueByte Terms, Privacy Policy, and food-inspection rules.")
        return self


class OrganizationOut(BaseModel):
    id: int
    name: str
    org_type: str
    account_subtype: str = "shop_hotel"
    verified_status: str
    is_verified: bool = False
    fssai_verified: bool = False
    fssai_number: str | None = None
    accepted_diet_types: list[str]
    wishlist_categories: list[str] = Field(default_factory=list)
    capacity_kg: float
    operating_hours_json: dict[str, str]
    address: str | None = None
    area_hint: str
    latitude: float
    longitude: float
    payouts_paused: bool = False
    cooldown_until: datetime | None = None
    is_demo: bool

    model_config = {"from_attributes": True}


class UserOut(BaseModel):
    id: int
    organization_id: int
    email: str
    full_name: str
    role: str
    login_role: str = "donor"
    account_subtype: str = "shop_hotel"
    is_verified: bool = False
    is_active: bool

    model_config = {"from_attributes": True}


class AuthMeOut(BaseModel):
    user: UserOut
    organization: OrganizationOut
    csrf_token: str
    demo_mode: bool
    payment_mode: str = "demo_gateway"
    server_time_utc: datetime
    clock_offset_minutes: int
    display_timezone: str
