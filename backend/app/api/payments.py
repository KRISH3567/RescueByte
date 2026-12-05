"""Single-gateway Demo Payment API (escrow hold, HMAC webhooks, auto-refunds, nightly payout)."""

import json
import secrets
from typing import Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthContext,
    get_app_clock,
    get_app_settings,
    get_auth_context,
    require_login_role_csrf,
    require_roles_csrf,
)
from app.clock import Clock
from app.config import Settings
from app.db.models import Claim, Donation, WalletTransaction
from app.db.session import get_db
from app.schemas.common import AppError
from app.services.payment_provider import (
    apply_verified_webhook,
    create_or_bypass_claim_payment,
    get_payment_provider,
    run_nightly_payout_batch,
)

router = APIRouter(prefix="/payments", tags=["payments"])


class PaymentOrderCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    claim_id: int = Field(..., gt=0)


class DemoSimulateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    outcome: Literal["SUCCESS", "FAILURE"]


def _serialize_wallet_tx(tx: WalletTransaction) -> dict[str, object]:
    return {
        "id": tx.id,
        "claim_id": tx.claim_id,
        "donation_id": tx.donation_id,
        "dest_shop_org_id": tx.dest_shop_org_id,
        "payment_mode": tx.payment_mode,
        "pg_order_id": tx.pg_order_id,
        "pg_payment_id": tx.pg_payment_id,
        "gross_amt": float(tx.gross_amt),
        "platform_fee": float(tx.platform_fee),
        "net_payout": float(tx.net_payout),
        "status": tx.status,
        "batch_payout_id": tx.batch_payout_id,
        "refund_ref": tx.refund_ref,
        "escrow_released_at": tx.escrow_released_at.isoformat() if tx.escrow_released_at else None,
        "paid_out_at": tx.paid_out_at.isoformat() if tx.paid_out_at else None,
        "refunded_at": tx.refunded_at.isoformat() if tx.refunded_at else None,
        "created_at": tx.created_at.isoformat(),
    }


@router.post("/orders")
def create_payment_order(
    body: PaymentOrderCreateRequest,
    auth: AuthContext = Depends(require_login_role_csrf("receiver", "admin")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> dict[str, object]:
    claim = db.get(Claim, body.claim_id)
    if claim is None:
        raise AppError(status_code=404, code="CLAIM_NOT_FOUND", message="Claim not found.")
    if (
        auth.user.login_role != "admin"
        and claim.receiver_user_id != auth.user.id
        and claim.claimed_by_user_id != auth.user.id
        and claim.ngo_org_id != auth.organization.id
    ):
        raise AppError(status_code=403, code="FORBIDDEN_CLAIM", message="Cannot create payment order for another user's claim.")
    donation = db.get(Donation, claim.donation_id)
    if donation is None:
        raise AppError(status_code=404, code="DONATION_NOT_FOUND", message="Listing not found.")

    tx = create_or_bypass_claim_payment(
        db,
        claim=claim,
        donation=donation,
        payer=auth.user,
        now=clock.now(),
        settings=settings,
    )
    db.commit()
    db.refresh(tx)
    provider = get_payment_provider(settings)
    return {
        "transaction": _serialize_wallet_tx(tx),
        "checkout": provider.create_order_payload(
            order_id=tx.pg_order_id or f"free_{tx.id}",
            amount_inr=tx.gross_amt,
            currency=donation.currency,
        ),
    }


@router.post("/webhook")
async def payment_webhook(
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> dict[str, object]:
    raw_bytes = await request.body()
    sig = request.headers.get("X-RescueByte-Signature", "")
    tx = apply_verified_webhook(
        db,
        raw_payload=raw_bytes,
        signature=sig,
        now=clock.now(),
        settings=settings,
    )
    return {"ok": True, "transaction": _serialize_wallet_tx(tx)}


@router.post("/demo/{pg_order_id}/simulate")
def simulate_demo_gateway(
    pg_order_id: str,
    body: DemoSimulateRequest,
    auth: AuthContext = Depends(require_login_role_csrf("receiver", "admin")),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    clock: Clock = Depends(get_app_clock),
) -> dict[str, object]:
    if settings.payment_mode != "demo_gateway":
        raise AppError(
            status_code=403,
            code="DEMO_GATEWAY_DISABLED",
            message="Demo payment simulation is disabled unless PAYMENT_MODE=demo_gateway.",
        )
    tx = db.scalar(select(WalletTransaction).where(WalletTransaction.pg_order_id == pg_order_id))
    if tx is None:
        raise AppError(status_code=404, code="ORDER_NOT_FOUND", message="Demo order not found.")
    if auth.user.login_role != "admin" and tx.payer_user_id != auth.user.id:
        claim = db.get(Claim, tx.claim_id) if tx.claim_id else None
        if claim is None or claim.ngo_org_id != auth.organization.id:
            raise AppError(status_code=403, code="FORBIDDEN_ORDER", message="Cannot simulate another user's payment order.")

    event_type = "payment.captured" if body.outcome == "SUCCESS" else "payment.failed"
    payload = {
        "event_id": f"evt_demo_{secrets.token_hex(6)}",
        "pg_order_id": pg_order_id,
        "pg_payment_id": f"pay_demo_{secrets.token_hex(6)}",
        "event_type": event_type,
    }
    raw_bytes = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    provider = get_payment_provider(settings)
    sig = provider.sign_webhook(raw_bytes, settings.demo_pg_webhook_secret)
    updated = apply_verified_webhook(
        db,
        raw_payload=raw_bytes,
        signature=sig,
        now=clock.now(),
        settings=settings,
    )
    return {"ok": True, "demo_badge": "Demo Mode — No Real Charge", "transaction": _serialize_wallet_tx(updated)}


@router.get("/ledger")
def list_wallet_ledger(
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[dict[str, object]]:
    stmt = select(WalletTransaction).order_by(desc(WalletTransaction.id)).limit(100)
    if auth.user.login_role != "admin":
        stmt = stmt.where(
            (WalletTransaction.payer_user_id == auth.user.id)
            | (WalletTransaction.dest_shop_org_id == auth.organization.id)
        )
    return [_serialize_wallet_tx(t) for t in db.scalars(stmt).all()]


@router.post("/nightly-payout")
def trigger_nightly_payout(
    auth: AuthContext = Depends(require_roles_csrf("ADMIN")),
    db: Session = Depends(get_db),
    clock: Clock = Depends(get_app_clock),
) -> dict[str, object]:
    return run_nightly_payout_batch(db, actor_user=auth.user, now=clock.now())
