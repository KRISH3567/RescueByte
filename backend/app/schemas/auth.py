"""Authentication and organization schemas."""

from datetime import datetime

from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=200)


class DemoSwitchRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)


class OrganizationOut(BaseModel):
    id: int
    name: str
    org_type: str
    verified_status: str
    fssai_number: str | None = None
    accepted_diet_types: list[str]
    capacity_kg: float
    operating_hours_json: dict[str, str]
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
