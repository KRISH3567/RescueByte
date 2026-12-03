"""Authentication and organization schemas."""

from datetime import datetime

from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=200)


class DemoSwitchRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)


class DonorRegisterRequest(BaseModel):
    shop_name: str = Field(..., min_length=2, max_length=160)
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=8, max_length=200)
    area_hint: str = Field(..., min_length=2, max_length=120)
    address: str = Field(..., min_length=5, max_length=300)
    proof_reference: str = Field(..., min_length=3, max_length=64)
    latitude: float = Field(default=12.9716, ge=-90, le=90)
    longitude: float = Field(default=77.5946, ge=-180, le=180)


class VolunteerRegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=8, max_length=200)
    ngo_org_id: int | None = Field(default=None, gt=0)


class NgoRegisterRequest(BaseModel):
    ngo_name: str = Field(..., min_length=2, max_length=160)
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=8, max_length=200)
    area_hint: str = Field(..., min_length=2, max_length=120)
    address: str = Field(..., min_length=5, max_length=300)
    registration_ref: str = Field(..., min_length=3, max_length=64)
    capacity_kg: float = Field(default=60.0, gt=0, le=5000)
    latitude: float = Field(default=12.9784, ge=-90, le=90)
    longitude: float = Field(default=77.6105, ge=-180, le=180)


class OrganizationOut(BaseModel):
    id: int
    name: str
    org_type: str
    verified_status: str
    fssai_number: str | None = None
    accepted_diet_types: list[str]
    capacity_kg: float
    operating_hours_json: dict[str, str]
    address: str | None = None
    area_hint: str
    latitude: float
    longitude: float
    cooldown_until: datetime | None = None
    is_demo: bool

    model_config = {"from_attributes": True}


class UserOut(BaseModel):
    id: int
    organization_id: int
    email: str
    full_name: str
    role: str
    is_active: bool

    model_config = {"from_attributes": True}


class AuthMeOut(BaseModel):
    user: UserOut
    organization: OrganizationOut
    csrf_token: str
    demo_mode: bool
    server_time_utc: datetime
    clock_offset_minutes: int
    display_timezone: str
