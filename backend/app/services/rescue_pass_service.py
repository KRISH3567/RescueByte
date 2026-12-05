"""RescuePass dignity token service: capped <=2/day IST, HMAC QR nonce anti-replay, <=150m shop GPS lock."""

from datetime import datetime, timedelta
from decimal import Decimal
import hashlib
import hmac
import json
import secrets
from zoneinfo import ZoneInfo

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import Settings
from app.db.models import Donation, Organization, PassRedemption, RescuePass, UsedNonce, User
from app.schemas.common import AppError
from app.services.audit_service import append_security_audit
from app.services.geo_service import haversine_km


def _hash_pin(pin: str, salt: str) -> str:
    return hashlib.sha256(f"{salt}:{pin.strip()}".encode("utf-8")).hexdigest()


def _verify_pin(pin: str, salt: str, expected_hash: str) -> bool:
    actual = _hash_pin(pin, salt)
    return hmac.compare_digest(actual, expected_hash)


def _sign_qr_blob(payload_dict: dict[str, object], secret: str) -> str:
    raw = json.dumps(payload_dict, sort_keys=True, separators=(",", ":")).encode("utf-8")
    sig = hmac.new(secret.encode("utf-8"), raw, hashlib.sha256).hexdigest()
    return f"RBPASS:{raw.hex()}:{sig}"


def _verify_qr_blob(token_str: str, secret: str) -> dict[str, object]:
    if not token_str.startswith("RBPASS:"):
        raise AppError(status_code=422, code="INVALID_QR_FORMAT", message="Malformed RescuePass QR token.")
    parts = token_str.split(":")
    if len(parts) != 3:
        raise AppError(status_code=422, code="INVALID_QR_FORMAT", message="Malformed RescuePass QR token segments.")
    try:
        raw = bytes.fromhex(parts[1])
        expected_sig = hmac.new(secret.encode("utf-8"), raw, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected_sig, parts[2]):
            raise AppError(status_code=403, code="INVALID_QR_SIGNATURE", message="RescuePass QR signature rejected.")
        parsed = json.loads(raw.decode("utf-8"))
        if not isinstance(parsed, dict) or "pass_uuid" not in parsed or "nonce" not in parsed or "exp" not in parsed:
            raise ValueError("Missing QR fields")
        return parsed
    except AppError:
        raise
    except Exception as exc:
        raise AppError(status_code=422, code="INVALID_QR_PAYLOAD", message="Could not decode RescuePass QR token.") from exc


def issue_rescue_pass(
    db: Session,
    *,
    issuer_user: User,
    issuer_ngo: Organization,
    beneficiary_alias: str,
    phone: str,
    pin: str,
    home_lat: float,
    home_lng: float,
    funded_balance_inr: Decimal,
    daily_limit: int,
    now: datetime,
) -> RescuePass:
    if issuer_ngo.org_type != "NGO" or issuer_ngo.verified_status != "VERIFIED" or not issuer_ngo.is_verified:
        raise AppError(status_code=403, code="NGO_VERIFICATION_REQUIRED", message="Only verified NGOs can issue RescuePasses.")
    if daily_limit < 1 or daily_limit > 2:
        raise AppError(status_code=422, code="INVALID_DAILY_LIMIT", message="RescuePass daily_limit must be 1 or 2.")

    phone_hash = hashlib.sha256(phone.strip().encode("utf-8")).hexdigest()
    existing = db.scalar(select(RescuePass).where(RescuePass.phone_hash == phone_hash))
    if existing is not None:
        raise AppError(status_code=409, code="PHONE_ALREADY_ENROLLED", message="A RescuePass already exists for that beneficiary phone.")

    salt = secrets.token_hex(8)
    rp = RescuePass(
        issuer_ngo_org_id=issuer_ngo.id,
        issued_by_user_id=issuer_user.id,
        beneficiary_alias=beneficiary_alias.strip(),
        phone_hash=phone_hash,
        pin_salt=salt,
        pin_hash=_hash_pin(pin, salt),
        qr_pass_uuid=f"rb-pass-{secrets.token_hex(6)}",
        daily_limit=daily_limit,
        home_lat=home_lat,
        home_lng=home_lng,
        funded_balance_inr=funded_balance_inr,
        active_status="ACTIVE",
        created_at=now,
        updated_at=now,
    )
    db.add(rp)
    db.flush()
    append_security_audit(
        db,
        event_type="RESCUE_PASS_ISSUED",
        severity="INFO",
        actor_user_id=issuer_user.id,
        actor_role=issuer_user.login_role,
        target_table="rescue_passes",
        target_id=rp.id,
        details={"issuer_ngo_org_id": issuer_ngo.id, "daily_limit": daily_limit},
        created_at=now,
    )
    db.commit()
    db.refresh(rp)
    return rp


def mint_rescue_pass_qr(
    db: Session,
    *,
    rescue_pass: RescuePass,
    now: datetime,
    settings: Settings,
    ttl_minutes: int = 10,
) -> dict[str, object]:
    if rescue_pass.active_status != "ACTIVE":
        raise AppError(status_code=403, code="PASS_NOT_ACTIVE", message="RescuePass is paused or revoked.")
    exp_dt = now + timedelta(minutes=ttl_minutes)
    payload = {
        "pass_uuid": rescue_pass.qr_pass_uuid,
        "nonce": secrets.token_urlsafe(12),
        "exp": int(exp_dt.timestamp()),
    }
    token = _sign_qr_blob(payload, settings.rescue_pass_hmac_secret)
    return {"qr_token": token, "pass_uuid": rescue_pass.qr_pass_uuid, "expires_at": exp_dt.isoformat()}


def redeem_rescue_pass(
    db: Session,
    *,
    donation_id: int,
    shop_org: Organization,
    scanner_user: User,
    qr_token: str | None,
    pass_uuid: str | None,
    pin: str | None,
    qty_kg: float,
    scanner_lat: float,
    scanner_lng: float,
    now: datetime,
    settings: Settings,
) -> PassRedemption:
    if qty_kg <= 0 or qty_kg > 1.5:
        raise AppError(status_code=422, code="INVALID_PASS_QTY", message="RescuePass slot quantity must be > 0 and <= 1.5 kg.")

    donation = db.get(Donation, donation_id)
    if donation is None or donation.donor_org_id != shop_org.id:
        raise AppError(status_code=403, code="FORBIDDEN_SHOP", message="Counter scan must belong to the donor shop's own batch.")
    if donation.status not in ("AVAILABLE", "CLAIMED") or donation.remaining_kg < qty_kg:
        raise AppError(status_code=409, code="INSUFFICIENT_BATCH_STOCK", message="Insufficient remaining kg in this batch.")
    if donation.pickup_deadline <= now or donation.use_by_at <= now:
        raise AppError(status_code=409, code="DONATION_EXPIRED", message="Batch expired.")

    # Enforce 150 m physical shop GPS lock
    distance_m = round(haversine_km(shop_org.latitude, shop_org.longitude, scanner_lat, scanner_lng) * 1000.0, 2)
    if distance_m > 150.0:
        raise AppError(
            status_code=403,
            code="SHOP_GPS_LOCK_FAILED",
            message=f"Scanner is {distance_m} m away from shop coordinates (max 150.0 m allowed).",
        )

    nonce_val: str
    nonce_exp: datetime
    resolved_uuid: str

    if qr_token:
        decoded = _verify_qr_blob(qr_token.strip(), settings.rescue_pass_hmac_secret)
        resolved_uuid = str(decoded["pass_uuid"])
        nonce_val = f"rp_qr:{decoded['nonce']}"
        exp_ts = int(decoded["exp"])  # type: ignore[arg-type]
        if exp_ts < int(now.timestamp()):
            raise AppError(status_code=410, code="QR_EXPIRED", message="RescuePass QR token expired; generate a fresh one.")
        nonce_exp = datetime.fromtimestamp(exp_ts, tz=now.tzinfo)
    elif pass_uuid and pin:
        resolved_uuid = pass_uuid.strip()
        nonce_val = f"rp_pin:{resolved_uuid}:{secrets.token_hex(8)}"
        nonce_exp = now + timedelta(hours=24)
    else:
        raise AppError(status_code=422, code="PASS_CREDENTIALS_REQUIRED", message="Provide either signed qr_token or (pass_uuid + pin).")

    rp = db.scalar(select(RescuePass).where(RescuePass.qr_pass_uuid == resolved_uuid))
    if rp is None or rp.active_status != "ACTIVE":
        raise AppError(status_code=404, code="PASS_NOT_FOUND", message="Active RescuePass not found.")

    if not qr_token:
        if rp.pin_locked_until is not None and rp.pin_locked_until > now:
            raise AppError(status_code=423, code="PIN_LOCKED", message="RescuePass PIN temporarily locked after wrong attempts.")
        if not _verify_pin(pin or "", rp.pin_salt, rp.pin_hash):
            rp.pin_attempts += 1
            if rp.pin_attempts >= 5:
                rp.pin_locked_until = now + timedelta(minutes=30)
            db.commit()
            raise AppError(status_code=403, code="INVALID_PASS_PIN", message="Incorrect RescuePass PIN.")
        rp.pin_attempts = 0
        rp.pin_locked_until = None

    day_ist = now.astimezone(ZoneInfo(settings.display_timezone)).strftime("%Y-%m-%d")
    today_count = db.scalar(
        select(func.count(PassRedemption.id)).where(
            PassRedemption.rescue_pass_id == rp.id,
            PassRedemption.redemption_day_ist == day_ist,
        )
    ) or 0
    if today_count >= min(rp.daily_limit, 2):
        raise AppError(
            status_code=409,
            code="RESCUE_PASS_DAILY_QUOTA_EXCEEDED",
            message="RescuePass daily quota (max 2 meals/day) reached for today.",
        )

    unit_amt = Decimal(donation.asking_price or Decimal("0.00"))
    charge_amt = (unit_amt * Decimal(str(qty_kg))).quantize(Decimal("0.01"))
    if rp.funded_balance_inr < charge_amt:
        raise AppError(status_code=402, code="INSUFFICIENT_PASS_BALANCE", message="RescuePass funded balance insufficient for paid slot.")

    nonce_row = UsedNonce(
        nonce=nonce_val,
        purpose="rescue_pass",
        rescue_pass_id=rp.id,
        expires_at=nonce_exp,
        consumed_at=now,
    )
    try:
        db.add(nonce_row)
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(status_code=409, code="QR_NONCE_REPLAYED", message="RescuePass QR token already used (replay blocked).") from exc

    # Atomically decrement remaining_kg without going negative
    upd = db.execute(
        update(Donation)
        .where(
            Donation.id == donation.id,
            Donation.remaining_kg >= qty_kg,
            Donation.status.in_(["AVAILABLE", "CLAIMED"]),
        )
        .values(
            remaining_kg=Donation.remaining_kg - qty_kg,
            version=Donation.version + 1,
            updated_at=now,
        )
    )
    if (upd.rowcount or 0) != 1:
        db.rollback()
        raise AppError(status_code=409, code="INSUFFICIENT_BATCH_STOCK", message="Concurrent redemption exhausted remaining slots.")

    rp.funded_balance_inr = (Decimal(rp.funded_balance_inr) - charge_amt).quantize(Decimal("0.01"))
    rp.updated_at = now
    db.refresh(donation)
    if donation.remaining_kg <= 0.001:
        donation.remaining_kg = 0.0
        donation.status = "COMPLETED"
        donation.delivered_at = now

    redemption = PassRedemption(
        rescue_pass_id=rp.id,
        donation_id=donation.id,
        shop_org_id=shop_org.id,
        scanner_user_id=scanner_user.id,
        nonce_id=nonce_row.id,
        qty_kg=qty_kg,
        amount_inr=charge_amt,
        scanner_lat=scanner_lat,
        scanner_lng=scanner_lng,
        distance_meters=distance_m,
        redemption_day_ist=day_ist,
        created_at=now,
    )
    db.add(redemption)
    append_security_audit(
        db,
        event_type="RESCUE_PASS_REDEEMED",
        severity="INFO",
        actor_user_id=scanner_user.id,
        actor_role=scanner_user.login_role,
        target_table="pass_redemptions",
        target_id=rp.id,
        donation_id=donation.id,
        details={"qty_kg": qty_kg, "distance_meters": distance_m, "day_ist": day_ist, "charge_amt": str(charge_amt)},
        created_at=now,
    )
    db.commit()
    db.refresh(redemption)
    return redemption
