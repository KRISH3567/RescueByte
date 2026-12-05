"""RescuePass issuance, signed QR minting, and 150m shop GPS-locked redemption routes."""

from decimal import Decimal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthContext,
    get_app_clock,
    get_app_settings,
    get_auth_context,
    require_login_role_csrf,
    require_verified_org,
)
from app.clock import Clock
from app.config import Settings
from app.db.models import RescuePass
from app.db.session import get_db
from app.schemas.common import AppError
from app.services.rescue_pass_service import issue_rescue_pass, mint_rescue_pass_qr, redeem_rescue_pass

router = APIRouter(prefix="/rescue-passes", tags=["rescue-passes"])


class RescuePassCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    beneficiary_alias: str = Field(..., min_length=2, max_length=120)
    phone: str = Field(..., min_length=8, max_length=20)
    pin: str = Field(..., min_length=4, max_length=12)
    home_lat: float = Field(..., ge=-90, le=90)
    home_lng: float = Field(..., ge=-180, le=180)
    funded_balance_inr: Decimal = Field(default=Decimal("0.00"), ge=0, le=10000)
    daily_limit: int = Field(default=2, ge=1, le=2)


class RescuePassRedeemRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    donation_id: int = Field(..., gt=0)
    qr_token: str | None = Field(default=None, max_length=1000)
    pass_uuid: str | None = Field(default=None, max_length=64)
    pin: str | None = Field(default=None, max_length=12)
    qty_kg: float = Field(default=1.0, gt=0, le=1.5)
    scanner_lat: float = Field(..., ge=-90, le=90)
    scanner_lng: float = Field(..., ge=-180, le=180)


def _serialize_pass(rp: RescuePass) -> dict[str, object]:
    return {
        "id": rp.id,
        "issuer_ngo_org_id": rp.issuer_ngo_org_id,
        "beneficiary_alias": rp.beneficiary_alias,
        "qr_pass_uuid": rp.qr_pass_uuid,
        "daily_limit": rp.daily_limit,
        "funded_balance_inr": float(rp.funded_balance_inr),
        "active_status": rp.active_status,
        "created_at": rp.created_at.isoformat(),
    }


@router.get("")
def list_rescue_passes(
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[dict[str, object]]:
    stmt = select(RescuePass).order_by(desc(RescuePass.id))
    if auth.user.login_role != "admin":
        if auth.user.account_subtype != "verified_ngo":
            raise AppError(status_code=403, code="FORBIDDEN_PASS_LIST", message="Only verified NGOs and admins can list RescuePasses.")
        require_verified_org(auth)
        stmt = stmt.where(RescuePass.issuer_ngo_org_id == auth.organization.id)
    return [_serialize_pass(rp) for rp in db.scalars(stmt).all()]


@router.post("", status_code=201)
def create_rescue_pass(
    body: RescuePassCreateRequest,
    auth: AuthContext = Depends(require_login_role_csrf("receiver", "admin")),
    db: Session = Depends(get_db),
    clock: Clock = Depends(get_app_clock),
) -> dict[str, object]:
    require_verified_org(auth)
    if auth.user.login_role != "admin" and auth.user.account_subtype != "verified_ngo":
        raise AppError(status_code=403, code="NGO_VERIFICATION_REQUIRED", message="Only verified NGOs can issue RescuePasses.")
    rp = issue_rescue_pass(
        db,
        issuer_user=auth.user,
        issuer_ngo=auth.organization,
        beneficiary_alias=body.beneficiary_alias,
        phone=body.phone,
        pin=body.pin,
        home_lat=body.home_lat,
        home_lng=body.home_lng,
        funded_balance_inr=body.funded_balance_inr,
        daily_limit=body.daily_limit,
        now=clock.now(),
    )
    return _serialize_pass(rp)


@router.post("/{pass_id}/qr")
def mint_qr_token_route(
    pass_id: int,
    auth: AuthContext = Depends(require_login_role_csrf("receiver", "admin")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> dict[str, object]:
    require_verified_org(auth)
    rp = db.get(RescuePass, pass_id)
    if rp is None:
        raise AppError(status_code=404, code="PASS_NOT_FOUND", message="RescuePass not found.")
    if auth.user.login_role != "admin" and rp.issuer_ngo_org_id != auth.organization.id:
        raise AppError(status_code=403, code="FORBIDDEN_PASS", message="Cannot mint QR for another NGO's beneficiary.")
    return mint_rescue_pass_qr(db, rescue_pass=rp, now=clock.now(), settings=settings)


@router.post("/redeem")
def redeem_rescue_pass_route(
    body: RescuePassRedeemRequest,
    auth: AuthContext = Depends(require_login_role_csrf("donor", "admin")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> dict[str, object]:
    require_verified_org(auth)
    red = redeem_rescue_pass(
        db,
        donation_id=body.donation_id,
        shop_org=auth.organization,
        scanner_user=auth.user,
        qr_token=body.qr_token,
        pass_uuid=body.pass_uuid,
        pin=body.pin,
        qty_kg=body.qty_kg,
        scanner_lat=body.scanner_lat,
        scanner_lng=body.scanner_lng,
        now=clock.now(),
        settings=settings,
    )
    return {
        "id": red.id,
        "rescue_pass_id": red.rescue_pass_id,
        "donation_id": red.donation_id,
        "qty_kg": red.qty_kg,
        "amount_inr": float(red.amount_inr),
        "distance_meters": red.distance_meters,
        "redemption_day_ist": red.redemption_day_ist,
        "created_at": red.created_at.isoformat(),
    }
