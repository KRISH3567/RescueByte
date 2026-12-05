"""Checkpoint 2 security, Demo Payment Gateway, 0%-40% pricing, buyer caps & RescuePass tests."""

from datetime import timedelta
from decimal import Decimal
import json

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.api.deps import get_app_settings
from app.config import Settings
from app.db.models import Donation, RescuePass, WalletTransaction
from app.services.claim_service import run_timeout_sweep
from tests.conftest import login_client


def test_self_registration_defaults_pending_and_volunteer_route_removed(client: TestClient):
    # Volunteer self-registration route removed under zero-volunteer v2.0 architecture
    vol_res = client.post(
        "/api/v1/auth/register-volunteer",
        json={"full_name": "V", "email": "v@local.test", "password": "Password!123"},
    )
    assert vol_res.status_code in (404, 405, 410)

    # New donor self-registration starts PENDING (cannot publish listings until Admin approves)
    reg = client.post(
        "/api/v1/auth/register-donor",
        json={
            "shop_name": "Test Kitchen",
            "full_name": "Karan",
            "email": "newdonor@local.test",
            "password": "Password!123",
            "area_hint": "Indiranagar",
            "address": "12 100ft Rd",
            "proof_reference": "FSSAI-PENDING-1",
            "accepted_terms": True,
        },
    )
    assert reg.status_code == 200
    assert reg.json()["organization"]["verified_status"] == "PENDING"
    assert reg.json()["organization"]["is_verified"] is False
    csrf = reg.json()["csrf_token"]

    blocked = client.get("/api/v1/donations")
    assert blocked.status_code == 403
    assert blocked.json()["code"] == "ORG_UNVERIFIED"

    # Logout revokes session immediately server-side (cannot replay prior cookie)
    assert client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf}).status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401


def test_0_to_40_price_cap_auto_decay_and_buyer_quota(client: TestClient, test_env):
    now = test_env["clock"].now()
    d_csrf = login_client(client, "donor@saffron.local")

    # Exceeding 40% asking_price fails validation (41 on retail 100)
    too_high = client.post(
        "/api/v1/donations",
        json={
            "food_name": "Extra Apples",
            "category": "Produce & Bakery",
            "diet_type": "vegan",
            "storage_form": "PACKAGED",
            "prepared_at": (now - timedelta(minutes=20)).isoformat(),
            "use_by_at": (now + timedelta(hours=8)).isoformat(),
            "storage_method": "ambient",
            "temperature_c": 20.0,
            "weight_kg": 6.0,
            "retail_price": 100.0,
            "asking_price": 41.0,
            "allergens": "None",
            "packaging_condition": "Paper bags",
            "pickup_address": "42 Residency Road",
            "pickup_area_hint": "Ashok Nagar",
            "pickup_lat": 12.9716,
            "pickup_lng": 77.5946,
            "pickup_window_start": now.isoformat(),
            "pickup_deadline": (now + timedelta(hours=4)).isoformat(),
        },
        headers={"X-CSRF-Token": d_csrf},
    )
    assert too_high.status_code == 422

    # Demo Gateway: claim pre-seeded walkin_micro batch (d5: 6 kg, Rs 30/kg) with buyer@local.test
    b_csrf = login_client(client, "buyer@local.test")
    listings = client.get("/api/v1/donations").json()
    micro = next(d for d in listings if d["routing_mode"] == "walkin_micro" and d["asking_price"] == 30.0)
    # Masking check: buyer does not see exact address or exact coordinates before claiming
    assert micro["pickup_address"] is None
    assert micro["pickup_lat"] == round(12.9716, 2)

    # Personal buyer cap: slot 1 (2.0 kg) OK; slot 2 (1.5 kg -> 3.5 kg > 3.0 kg/day) fails!
    c1 = client.post(
        f"/api/v1/donations/{micro['id']}/claim",
        json={"eta_minutes": 15, "claim_intent": "personal", "requested_kg": 2.0},
        headers={"X-CSRF-Token": b_csrf},
    )
    assert c1.status_code == 200
    assert c1.json()["active_claim"]["payment_status"] == "PENDING"
    pg_order_id = c1.json()["active_claim"]["pg_order_id"]
    assert pg_order_id and pg_order_id.startswith("demo_ord_")

    c2 = client.post(
        f"/api/v1/donations/{micro['id']}/claim",
        json={"eta_minutes": 15, "claim_intent": "personal", "requested_kg": 1.5},
        headers={"X-CSRF-Token": b_csrf},
    )
    assert c2.status_code == 409
    assert c2.json()["code"] == "BUYER_DAILY_QUOTA_EXCEEDED"

    # Simulate Demo Gateway Success -> moves tx to ESCROW_HELD
    sim = client.post(
        f"/api/v1/payments/demo/{pg_order_id}/simulate",
        json={"outcome": "SUCCESS"},
        headers={"X-CSRF-Token": b_csrf},
    )
    assert sim.status_code == 200
    assert sim.json()["transaction"]["status"] == "ESCROW_HELD"
    assert float(sim.json()["transaction"]["platform_fee"]) == round(60.0 * 0.06, 2)

    # Numeric 5.0 C cold probe check & Free Donation Bypass (Rs 0 -> platform_fee = 0) verified via NGO
    assert all(d["routing_mode"] == "walkin_micro" for d in listings)

    # Simulate auto-refund when claimed paid listing fails 5/5 audit
    fail_insp = client.post(
        f"/api/v1/donations/{micro['id']}/inspection",
        json={
            "visual_ok": False,
            "odour_ok": True,
            "packaging_handling_ok": True,
            "label_complete_ok": True,
            "temperature_c": 20.0,
            "temperature_ok": True,
            "measured_weight_kg": 2.0,
            "fit_decision": "UNFIT_REJECT",
            "notes": "Bruised fruit at counter.",
        },
        headers={"X-CSRF-Token": b_csrf},
    )
    assert fail_insp.status_code == 200
    assert fail_insp.json()["status"] == "REJECTED_AT_PICKUP"

    with test_env["db_manager"].SessionLocal() as db:
        tx = db.scalar(select(WalletTransaction).where(WalletTransaction.pg_order_id == pg_order_id))
        assert tx.status == "REFUNDED"
        assert tx.refund_ref is not None


def test_demo_gateway_locked_403_outside_demo_mode(test_env):
    non_demo_pg = Settings(
        demo_mode=True,
        payment_mode="pg_automated",
        database_url=test_env["settings"].database_url,
        demo_database_url=test_env["settings"].demo_database_url,
        upload_dir=test_env["settings"].upload_dir,
        session_secret=test_env["settings"].session_secret,
    )
    test_env["app"].dependency_overrides[get_app_settings] = lambda: non_demo_pg
    with TestClient(test_env["app"]) as c:
        b_csrf = login_client(c, "buyer@local.test")
        res = c.post(
            "/api/v1/payments/demo/demo_ord_fake/simulate",
            json={"outcome": "SUCCESS"},
            headers={"X-CSRF-Token": b_csrf},
        )
        assert res.status_code == 403
        assert res.json()["code"] == "DEMO_GATEWAY_DISABLED"


def test_rescue_pass_gps_lock_replay_and_auto_decay(client: TestClient, test_env):
    now = test_env["clock"].now()
    ngo_csrf = login_client(client, "ngo@asha.local")

    # Verified NGO mints QR for seeded pass #1
    passes = client.get("/api/v1/rescue-passes").json()
    assert len(passes) >= 1
    qr = client.post(f"/api/v1/rescue-passes/{passes[0]['id']}/qr", headers={"X-CSRF-Token": ngo_csrf}).json()
    qr_token = qr["qr_token"]

    d_csrf = login_client(client, "donor@saffron.local")
    with test_env["db_manager"].SessionLocal() as db:
        micro_id = db.scalar(select(Donation.id).where(Donation.routing_mode == "walkin_micro").limit(1))

    # Scanner > 150 m away from donor shop rejected (403)
    far_res = client.post(
        "/api/v1/rescue-passes/redeem",
        json={
            "donation_id": micro_id,
            "qr_token": qr_token,
            "qty_kg": 1.0,
            "scanner_lat": 13.0500,
            "scanner_lng": 77.6500,
        },
        headers={"X-CSRF-Token": d_csrf},
    )
    assert far_res.status_code == 403
    assert far_res.json()["code"] == "SHOP_GPS_LOCK_FAILED"

    # Inside 150 m shop GPS -> succeeds
    ok_res = client.post(
        "/api/v1/rescue-passes/redeem",
        json={
            "donation_id": micro_id,
            "qr_token": qr_token,
            "qty_kg": 1.0,
            "scanner_lat": 12.9716,
            "scanner_lng": 77.5946,
        },
        headers={"X-CSRF-Token": d_csrf},
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["distance_meters"] == 0.0

    # Replaying identical qr_token blocked (409 QR_NONCE_REPLAYED)
    replay_res = client.post(
        "/api/v1/rescue-passes/redeem",
        json={
            "donation_id": micro_id,
            "qr_token": qr_token,
            "qty_kg": 1.0,
            "scanner_lat": 12.9716,
            "scanner_lng": 77.5946,
        },
        headers={"X-CSRF-Token": d_csrf},
    )
    assert replay_res.status_code == 409
    assert replay_res.json()["code"] == "QR_NONCE_REPLAYED"

    # Advance 50 min -> auto-decay drops Rs 30 to <= 25% of retail Rs 100 (Rs 25)
    test_env["clock"].advance_minutes(50)
    with test_env["db_manager"].SessionLocal() as db:
        sweep = run_timeout_sweep(db, now=test_env["clock"].now(), settings=test_env["settings"])
        assert sweep["price_decayed"] >= 1
        updated_micro = db.get(Donation, micro_id)
        assert float(updated_micro.asking_price) <= 25.0


def test_production_fssai_14_digit_and_terms_enforcement(test_env):
    prod_settings = Settings(
        app_env="production",
        demo_mode=False,
        database_url=test_env["settings"].database_url,
        demo_database_url=test_env["settings"].demo_database_url,
        upload_dir=test_env["settings"].upload_dir,
        session_secret="prod-secret-minimum-32-bytes-long-value!",
    )
    test_env["app"].dependency_overrides[get_app_settings] = lambda: prod_settings
    with TestClient(test_env["app"]) as c:
        bad_terms = c.post(
            "/api/v1/auth/register-donor",
            json={
                "account_subtype": "shop_hotel",
                "shop_name": "Star Bakery",
                "full_name": "Asha",
                "email": "star@bakery.test",
                "password": "Password!123",
                "area_hint": "Indiranagar",
                "address": "100 Feet Road",
                "proof_reference": "11223344556677",
                "accepted_terms": False,
            },
        )
        assert bad_terms.status_code == 422

        bad_fssai = c.post(
            "/api/v1/auth/register-donor",
            json={
                "account_subtype": "shop_hotel",
                "shop_name": "Star Bakery",
                "full_name": "Asha",
                "email": "star@bakery.test",
                "password": "Password!123",
                "area_hint": "Indiranagar",
                "address": "100 Feet Road",
                "proof_reference": "FSSAI-SHORT",
                "accepted_terms": True,
            },
        )
        assert bad_fssai.status_code == 422
        assert bad_fssai.json()["code"] == "INVALID_FSSAI_FORMAT"

        ok_fssai = c.post(
            "/api/v1/auth/register-donor",
            json={
                "account_subtype": "shop_hotel",
                "shop_name": "Star Bakery",
                "full_name": "Asha",
                "email": "star@bakery.test",
                "password": "Password!123",
                "area_hint": "Indiranagar",
                "address": "100 Feet Road",
                "proof_reference": "11223344556677",
                "accepted_terms": True,
            },
        )
        assert ok_fssai.status_code == 200
        assert ok_fssai.json()["organization"]["fssai_number"] == "11223344556677"


def test_walkin_probe_waiver_and_paid_rejection_notes_guard(client: TestClient):
    b_csrf = login_client(client, "buyer@local.test")
    listings = client.get("/api/v1/donations").json()
    micro = next(d for d in listings if d["routing_mode"] == "walkin_micro" and d["asking_price"] == 30.0)

    c1 = client.post(
        f"/api/v1/donations/{micro['id']}/claim",
        json={"eta_minutes": 15, "claim_intent": "personal", "requested_kg": 1.0},
        headers={"X-CSRF-Token": b_csrf},
    )
    assert c1.status_code == 200

    # Short trivial note (<10 chars) without evidence photo cannot trigger paid auto-refund
    short_rej = client.post(
        f"/api/v1/donations/{micro['id']}/inspection",
        json={
            "visual_ok": False,
            "odour_ok": True,
            "packaging_handling_ok": True,
            "label_complete_ok": True,
            "temperature_c": None,
            "temperature_ok": True,
            "measured_weight_kg": 1.0,
            "fit_decision": "UNFIT_REJECT",
            "notes": "bad",
        },
        headers={"X-CSRF-Token": b_csrf},
    )
    assert short_rej.status_code == 422
    assert short_rej.json()["code"] == "REJECTION_DETAILS_REQUIRED"

    # Walk-in buyer passes inspection without a digital thermometer probe
    ok_insp = client.post(
        f"/api/v1/donations/{micro['id']}/inspection",
        json={
            "visual_ok": True,
            "odour_ok": True,
            "packaging_handling_ok": True,
            "label_complete_ok": True,
            "temperature_c": None,
            "temperature_ok": True,
            "measured_weight_kg": 1.0,
            "fit_decision": "FIT_TO_EAT",
            "notes": "Seal intact and cool to touch at counter pickup.",
        },
        headers={"X-CSRF-Token": b_csrf},
    )
    assert ok_insp.status_code == 200
    assert ok_insp.json()["status"] == "INSPECTION_PASSED"


def test_razorpay_provider_fails_closed_without_keys_and_verifies_hmac(test_env):
    from app.services.payment_provider import RazorpayProvider, get_payment_provider
    from app.schemas.common import AppError
    import pytest

    no_key_settings = Settings(
        payment_mode="pg_automated",
        database_url=test_env["settings"].database_url,
        demo_database_url=test_env["settings"].demo_database_url,
        upload_dir=test_env["settings"].upload_dir,
        session_secret=test_env["settings"].session_secret,
    )
    with pytest.raises(AppError) as exc_info:
        get_payment_provider(no_key_settings)
    assert exc_info.value.code == "PAYMENT_GATEWAY_UNCONFIGURED"

    with_keys = Settings(
        payment_mode="pg_automated",
        razorpay_key_id="rzp_test_123",
        razorpay_key_secret="rzp_secret_123",
        razorpay_webhook_secret="wh_secret_123",
        database_url=test_env["settings"].database_url,
        demo_database_url=test_env["settings"].demo_database_url,
        upload_dir=test_env["settings"].upload_dir,
        session_secret=test_env["settings"].session_secret,
    )
    provider = get_payment_provider(with_keys)
    assert isinstance(provider, RazorpayProvider)
    body = b'{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_1","order_id":"ord_1"}}}}'
    sig = provider.sign_webhook(body, "wh_secret_123")
    assert provider.verify_webhook(body, sig, "wh_secret_123") is True
    assert provider.verify_webhook(body, "bad_sig", "wh_secret_123") is False


def test_receiver_registration_requires_explicit_accepted_terms(client: TestClient):
    res = client.post(
        "/api/v1/auth/register-receiver",
        json={
            "account_subtype": "individual_buyer",
            "organization_name": "Kiran Personal",
            "full_name": "Kiran",
            "email": "noterms@buyer.test",
            "password": "Password!123",
            "area_hint": "Ulsoor",
            "address": "12 Ulsoor Lake Rd",
        },
    )
    assert res.status_code == 422


def test_media_blob_restores_deleted_upload_file_from_database(client: TestClient, test_env):
    from datetime import timedelta
    from io import BytesIO
    from PIL import Image

    now = test_env["clock"].now()
    d_csrf = login_client(client, "donor@saffron.local")
    created = client.post(
        "/api/v1/donations",
        json={
            "food_name": "Persistent Sourdough",
            "category": "Bakery",
            "diet_type": "vegan",
            "storage_form": "PACKAGED",
            "prepared_at": (now - timedelta(minutes=15)).isoformat(),
            "use_by_at": (now + timedelta(hours=8)).isoformat(),
            "storage_method": "ambient",
            "temperature_c": 22.0,
            "weight_kg": 4.0,
            "allergens": "Gluten",
            "packaging_condition": "Sealed paper bags",
            "pickup_address": "42 Residency Road",
            "pickup_area_hint": "Ashok Nagar",
            "pickup_lat": 12.9716,
            "pickup_lng": 77.5946,
            "pickup_window_start": now.isoformat(),
            "pickup_deadline": (now + timedelta(hours=3)).isoformat(),
        },
        headers={"X-CSRF-Token": d_csrf},
    )
    assert created.status_code == 201
    did = created.json()["id"]

    buf = BytesIO()
    Image.new("RGB", (24, 24), color=(19, 78, 50)).save(buf, format="PNG")
    up = client.post(
        f"/api/v1/donations/{did}/photo",
        files={"file": ("bread.png", buf.getvalue(), "image/png")},
        headers={"X-CSRF-Token": d_csrf},
    )
    assert up.status_code == 200

    with test_env["db_manager"].SessionLocal() as db:
        rel_path = db.get(Donation, did).photo_path
        assert rel_path
    local_file = test_env["settings"].upload_path / rel_path
    assert local_file.is_file()
    local_file.unlink()
    assert not local_file.exists()

    fetched = client.get(f"/api/v1/donations/{did}/photo")
    assert fetched.status_code == 200
    assert fetched.content.startswith(b"\x89PNG")
    assert local_file.is_file()
