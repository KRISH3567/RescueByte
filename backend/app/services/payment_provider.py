"""Swappable PaymentProvider adapter + DemoGatewayProvider (PAYMENT_MODE=demo_gateway)."""

from datetime import datetime
from decimal import Decimal
import hashlib
import hmac
import json
import secrets
from typing import Protocol

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db.models import Claim, Donation, Organization, User, WalletTransaction
from app.schemas.common import AppError
from app.services.audit_service import append_security_audit


class PaymentProvider(Protocol):
    mode: str

    def create_order_payload(self, *, order_id: str, amount_inr: Decimal, currency: str) -> dict[str, object]:
        ...

    def sign_webhook(self, raw_payload: bytes, secret: str) -> str:
        ...

    def verify_webhook(self, raw_payload: bytes, signature: str, secret: str) -> bool:
        ...


class DemoGatewayProvider:
    """In-repo Demo Payment Gateway enforcing real HMAC signatures, escrow, refunds & fee math."""

    mode = "demo_gateway"

    def create_order_payload(self, *, order_id: str, amount_inr: Decimal, currency: str) -> dict[str, object]:
        return {
            "provider": "demo_gateway",
            "demo_badge": "Demo Mode — No Real Charge",
            "pg_order_id": order_id,
            "amount_inr": str(amount_inr),
            "currency": currency,
        }

    def sign_webhook(self, raw_payload: bytes, secret: str) -> str:
        return hmac.new(secret.encode("utf-8"), raw_payload, hashlib.sha256).hexdigest()

    def verify_webhook(self, raw_payload: bytes, signature: str, secret: str) -> bool:
        expected = self.sign_webhook(raw_payload, secret)
        clean_sig = signature.strip()
        if clean_sig.startswith("sha256="):
            clean_sig = clean_sig.removeprefix("sha256=")
        return bool(clean_sig) and hmac.compare_digest(expected, clean_sig)


class RazorpayProvider:
    """Production Razorpay Orders + HMAC-SHA256 webhook verification adapter."""

    mode = "pg_automated"

    def __init__(self, settings: Settings) -> None:
        self.key_id = settings.razorpay_key_id.strip()
        self.key_secret = settings.razorpay_key_secret.strip()
        self.webhook_secret = settings.razorpay_webhook_secret.strip()
        if not self.key_id or not self.key_secret:
            raise AppError(
                status_code=503,
                code="PAYMENT_GATEWAY_UNCONFIGURED",
                message="Razorpay API keys are not configured for pg_automated mode.",
            )

    def create_order_payload(self, *, order_id: str, amount_inr: Decimal, currency: str) -> dict[str, object]:
        amount_paise = int((amount_inr * Decimal("100")).quantize(Decimal("1")))
        resp = httpx.post(
            "https://api.razorpay.com/v1/orders",
            auth=(self.key_id, self.key_secret),
            json={"amount": amount_paise, "currency": currency, "receipt": order_id[:40], "payment_capture": 1},
            timeout=10.0,
        )
        if resp.status_code >= 400:
            raise AppError(status_code=502, code="PAYMENT_GATEWAY_ERROR", message="Could not create Razorpay order.")
        data = resp.json()
        return {
            "provider": "razorpay",
            "key_id": self.key_id,
            "pg_order_id": data.get("id", order_id),
            "amount_inr": str(amount_inr),
            "amount_paise": amount_paise,
            "currency": currency,
        }

    def sign_webhook(self, raw_payload: bytes, secret: str) -> str:
        return hmac.new(secret.encode("utf-8"), raw_payload, hashlib.sha256).hexdigest()

    def verify_webhook(self, raw_payload: bytes, signature: str, secret: str) -> bool:
        expected = self.sign_webhook(raw_payload, secret)
        clean_sig = signature.strip().removeprefix("sha256=")
        return bool(clean_sig) and hmac.compare_digest(expected, clean_sig)


def get_payment_provider(settings: Settings) -> DemoGatewayProvider | RazorpayProvider:
    if settings.payment_mode == "pg_automated":
        return RazorpayProvider(settings)
    return DemoGatewayProvider()


def create_or_bypass_claim_payment(
    db: Session,
    *,
    claim: Claim,
    donation: Donation,
    payer: User,
    now: datetime,
    settings: Settings,
) -> WalletTransaction:
    """Bypass PG at Rs 0 Free (fee=0); otherwise open server-calculated ORDER_CREATED escrow record."""
    existing = db.scalar(
        select(WalletTransaction)
        .where(WalletTransaction.claim_id == claim.id)
        .order_by(WalletTransaction.id.desc())
        .limit(1)
    )
    if existing is not None and existing.status in ("FREE_BYPASS", "ORDER_CREATED", "ESCROW_HELD", "PAYOUT_QUEUED", "PAID_OUT"):
        return existing

    gross = Decimal(claim.total_amount_inr).quantize(Decimal("0.01"))
    if gross <= Decimal("0.00"):
        claim.is_paid = False
        claim.payment_status = "NONE"
        tx = WalletTransaction(
            claim_id=claim.id,
            donation_id=donation.id,
            payer_user_id=payer.id,
            dest_shop_org_id=donation.donor_org_id,
            payment_mode="free_bypass",
            pg_order_id=None,
            pg_payment_id=None,
            pg_event_id=None,
            idempotency_key=f"free:{claim.id}:{secrets.token_hex(6)}",
            gross_amt=Decimal("0.00"),
            platform_fee=Decimal("0.00"),
            net_payout=Decimal("0.00"),
            status="FREE_BYPASS",
            created_at=now,
            updated_at=now,
        )
        db.add(tx)
        db.flush()
        return tx

    fee = (gross * Decimal(str(settings.platform_fee_rate))).quantize(Decimal("0.01"))
    net = (gross - fee).quantize(Decimal("0.01"))
    order_id = f"demo_ord_{claim.id}_{secrets.token_hex(6)}"
    provider = get_payment_provider(settings)
    if isinstance(provider, RazorpayProvider):
        pg_data = provider.create_order_payload(order_id=order_id, amount_inr=gross, currency=donation.currency)
        order_id = str(pg_data["pg_order_id"])
    tx = WalletTransaction(
        claim_id=claim.id,
        donation_id=donation.id,
        payer_user_id=payer.id,
        dest_shop_org_id=donation.donor_org_id,
        payment_mode=settings.payment_mode,
        pg_order_id=order_id,
        pg_payment_id=None,
        pg_event_id=None,
        idempotency_key=f"ord:{claim.id}:{secrets.token_hex(6)}",
        gross_amt=gross,
        platform_fee=fee,
        net_payout=net,
        status="ORDER_CREATED",
        created_at=now,
        updated_at=now,
    )
    claim.is_paid = True
    claim.payment_status = "PENDING"
    db.add(tx)
    db.flush()
    append_security_audit(
        db,
        event_type="PAYMENT_ORDER_CREATED",
        severity="INFO",
        actor_user_id=payer.id,
        actor_role=payer.login_role,
        target_table="wallet_transactions",
        target_id=tx.id,
        donation_id=donation.id,
        details={"pg_order_id": order_id, "gross_amt": str(gross), "fee": str(fee), "mode": settings.payment_mode},
        created_at=now,
    )
    return tx


def apply_verified_webhook(
    db: Session,
    *,
    raw_payload: bytes,
    signature: str,
    now: datetime,
    settings: Settings,
) -> WalletTransaction:
    provider = get_payment_provider(settings)
    webhook_secret = (
        settings.razorpay_webhook_secret
        if isinstance(provider, RazorpayProvider)
        else settings.demo_pg_webhook_secret
    )
    if not provider.verify_webhook(raw_payload, signature, webhook_secret):
        raise AppError(status_code=403, code="INVALID_WEBHOOK_SIGNATURE", message="Webhook HMAC signature verification failed.")

    try:
        payload = json.loads(raw_payload.decode("utf-8"))
    except Exception as exc:
        raise AppError(status_code=422, code="INVALID_WEBHOOK_JSON", message="Malformed webhook payload.") from exc

    # Normalize Razorpay webhook envelope if present
    rzp_entity = ((payload.get("payload") or {}).get("payment") or {}).get("entity") or {}
    event_id = str(payload.get("event_id") or rzp_entity.get("id") or "").strip()
    order_id = str(payload.get("pg_order_id") or rzp_entity.get("order_id") or "").strip()
    payment_id = str(payload.get("pg_payment_id") or rzp_entity.get("id") or "").strip()
    event_type = str(payload.get("event_type") or payload.get("event") or "").strip()
    if not event_id or not order_id or event_type not in ("payment.captured", "payment.failed"):
        raise AppError(status_code=422, code="INVALID_WEBHOOK_FIELDS", message="Required webhook fields missing or invalid.")

    dup = db.scalar(select(WalletTransaction).where(WalletTransaction.pg_event_id == event_id))
    if dup is not None:
        return dup

    tx = db.scalar(select(WalletTransaction).where(WalletTransaction.pg_order_id == order_id))
    if tx is None:
        raise AppError(status_code=404, code="ORDER_NOT_FOUND", message="Payment order not found.")

    claim = db.get(Claim, tx.claim_id) if tx.claim_id else None
    tx.pg_event_id = event_id
    tx.pg_payment_id = payment_id or tx.pg_payment_id
    tx.updated_at = now

    if event_type == "payment.captured":
        if tx.status in ("ORDER_CREATED", "FAILED"):
            tx.status = "ESCROW_HELD"
        if claim is not None:
            claim.payment_status = "ESCROW_HELD"
    else:
        if tx.status == "ORDER_CREATED":
            tx.status = "FAILED"
        if claim is not None:
            claim.payment_status = "FAILED"

    append_security_audit(
        db,
        event_type=f"WEBHOOK_{event_type.upper().replace('.', '_')}",
        severity="INFO" if event_type == "payment.captured" else "WARN",
        actor_user_id=tx.payer_user_id,
        actor_role="PAYMENT_GATEWAY",
        target_table="wallet_transactions",
        target_id=tx.id,
        donation_id=tx.donation_id,
        details={"pg_order_id": order_id, "event_id": event_id, "new_status": tx.status},
        created_at=now,
    )
    db.commit()
    db.refresh(tx)
    return tx


def release_escrow_for_claim(db: Session, *, claim_id: int, now: datetime) -> int:
    txs = db.scalars(
        select(WalletTransaction).where(
            WalletTransaction.claim_id == claim_id,
            WalletTransaction.status == "ESCROW_HELD",
        )
    ).all()
    count = 0
    claim = db.get(Claim, claim_id)
    for tx in txs:
        tx.status = "PAYOUT_QUEUED"
        tx.escrow_released_at = now
        tx.updated_at = now
        count += 1
        append_security_audit(
            db,
            event_type="ESCROW_RELEASED_TO_PAYOUT",
            severity="INFO",
            actor_user_id=None,
            actor_role="SYSTEM",
            target_table="wallet_transactions",
            target_id=tx.id,
            donation_id=tx.donation_id,
            details={"net_payout": str(tx.net_payout), "dest_shop_org_id": tx.dest_shop_org_id},
            created_at=now,
        )
    if claim is not None and count > 0:
        claim.payment_status = "SETTLED"
    return count


def auto_refund_escrow(
    db: Session,
    *,
    donation_id: int,
    claim_id: int | None = None,
    reason: str,
    now: datetime,
) -> int:
    stmt = select(WalletTransaction).where(
        WalletTransaction.donation_id == donation_id,
        WalletTransaction.status.in_(["ORDER_CREATED", "ESCROW_HELD", "PAYOUT_QUEUED"]),
    )
    if claim_id is not None:
        stmt = stmt.where(WalletTransaction.claim_id == claim_id)
    txs = db.scalars(stmt).all()
    refunded = 0
    for tx in txs:
        if tx.status == "ORDER_CREATED":
            tx.status = "FAILED"
        else:
            tx.status = "REFUNDED"
            tx.refund_ref = f"refund_{tx.id}_{secrets.token_hex(4)}"
            tx.refunded_at = now
        tx.updated_at = now
        if tx.claim_id:
            claim = db.get(Claim, tx.claim_id)
            if claim is not None:
                claim.payment_status = "REFUNDED"
        refunded += 1
        append_security_audit(
            db,
            event_type="ESCROW_AUTO_REFUNDED",
            severity="WARN",
            actor_user_id=None,
            actor_role="SYSTEM",
            target_table="wallet_transactions",
            target_id=tx.id,
            donation_id=donation_id,
            details={"reason": reason, "refund_ref": tx.refund_ref, "status": tx.status},
            created_at=now,
        )
    return refunded


def run_nightly_payout_batch(db: Session, *, actor_user: User, now: datetime) -> dict[str, object]:
    queued = db.scalars(
        select(WalletTransaction).where(WalletTransaction.status == "PAYOUT_QUEUED").order_by(WalletTransaction.id.asc())
    ).all()
    batch_id = f"batch_{now.strftime('%Y%m%d_%H%M%S')}_{secrets.token_hex(3)}"
    paid_count = 0
    skipped_paused = 0
    total_paid_inr = Decimal("0.00")

    for tx in queued:
        shop = db.get(Organization, tx.dest_shop_org_id)
        if shop is not None and shop.payouts_paused:
            skipped_paused += 1
            continue
        tx.status = "PAID_OUT"
        tx.batch_payout_id = batch_id
        tx.paid_out_at = now
        tx.updated_at = now
        paid_count += 1
        total_paid_inr += Decimal(tx.net_payout)

    append_security_audit(
        db,
        event_type="NIGHTLY_PAYOUT_BATCH_SETTLED",
        severity="INFO",
        actor_user_id=actor_user.id,
        actor_role=actor_user.login_role,
        target_table="wallet_transactions",
        target_id=batch_id,
        details={"paid_count": paid_count, "skipped_paused": skipped_paused, "total_paid_inr": str(total_paid_inr)},
        created_at=now,
    )
    db.commit()
    return {
        "batch_payout_id": batch_id,
        "paid_count": paid_count,
        "skipped_paused": skipped_paused,
        "total_paid_inr": float(total_paid_inr),
    }
