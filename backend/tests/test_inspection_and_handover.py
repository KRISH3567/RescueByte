"""Tests for volunteer arrival, mandatory inspection, lapsed inspection, and one-time pickup tokens."""

from datetime import timedelta
from io import BytesIO

from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import select

from app.db.models import User
from app.services.claim_service import run_timeout_sweep
from tests.conftest import login_client


def _clean_png() -> bytes:
    img = Image.new("RGB", (32, 32), color=(20, 83, 45))
    buf = BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _setup_claimed_assigned(client: TestClient, test_env):
    now = test_env["clock"].now()
    d_csrf = login_client(client, "donor@saffron.local")
    r = client.post(
        "/api/v1/donations",
        json={
            "food_name": "Dal Makhani & Jeera Rice",
            "category": "Prepared Meals",
            "diet_type": "vegetarian",
            "storage_form": "PREPARED",
            "prepared_at": (now - timedelta(minutes=20)).isoformat(),
            "use_by_at": (now + timedelta(hours=6)).isoformat(),
            "storage_method": "cold",
            "temperature_c": 4.0,
            "temperature_unknown": False,
            "weight_kg": 10.0,
            "allergens": "Dairy",
            "packaging_condition": "Sealed steel containers",
            "pickup_address": "42 Residency Road",
            "pickup_area_hint": "Ashok Nagar",
            "pickup_lat": 12.9716,
            "pickup_lng": 77.5946,
            "pickup_window_start": now.isoformat(),
            "pickup_deadline": (now + timedelta(hours=3)).isoformat(),
        },
        headers={"X-CSRF-Token": d_csrf},
    )
    did = r.json()["id"]
    client.post(
        f"/api/v1/donations/{did}/photo",
        files={"file": ("dal.png", _clean_png(), "image/png")},
        headers={"X-CSRF-Token": d_csrf},
    )
    client.post(f"/api/v1/donations/{did}/submit", headers={"X-CSRF-Token": d_csrf})

    ngo_csrf = login_client(client, "ngo@asha.local")
    client.post(f"/api/v1/donations/{did}/claim", json={"eta_minutes": 20}, headers={"X-CSRF-Token": ngo_csrf})

    with test_env["db_manager"].SessionLocal() as db:
        vol1 = db.scalar(select(User).where(User.email == "volunteer@asha.local"))
    client.post(
        f"/api/v1/donations/{did}/assign",
        json={"volunteer_user_id": vol1.id},
        headers={"X-CSRF-Token": ngo_csrf},
    )
    return did


def _pass_payload():
    return {
        "visual_ok": True,
        "odour_ok": True,
        "packaging_handling_ok": True,
        "label_complete_ok": True,
        "temperature_c": 4.5,
        "temperature_ok": True,
        "measured_weight_kg": 9.8,
        "fit_decision": "FIT_TO_EAT",
        "notes": "All checks verified on arrival.",
    }


def test_unassigned_volunteer_refused_and_failed_check_blocks_pass(client: TestClient, test_env):
    did = _setup_claimed_assigned(client, test_env)

    # Unassigned volunteer from another NGO refused
    v2_csrf = login_client(client, "volunteer2@navjeevan.local")
    assert (
        client.post(
            f"/api/v1/donations/{did}/inspection",
            json=_pass_payload(),
            headers={"X-CSRF-Token": v2_csrf},
        ).status_code
        == 403
    )

    # Assigned volunteer passes FIT_TO_EAT with odour_ok=False -> blocked 422
    v1_csrf = login_client(client, "volunteer@asha.local")
    bad = _pass_payload()
    bad["odour_ok"] = False
    r_bad = client.post(
        f"/api/v1/donations/{did}/inspection",
        json=bad,
        headers={"X-CSRF-Token": v1_csrf},
    )
    assert r_bad.status_code == 422

    # Failing with UNFIT_REJECT transitions to REJECTED_AT_PICKUP and blocks token generation
    bad["fit_decision"] = "UNFIT_REJECT"
    bad["notes"] = "Sour odour detected on opening container."
    r_rej = client.post(
        f"/api/v1/donations/{did}/inspection",
        json=bad,
        headers={"X-CSRF-Token": v1_csrf},
    )
    assert r_rej.status_code == 200
    assert r_rej.json()["status"] == "REJECTED_AT_PICKUP"

    d_csrf = login_client(client, "donor@saffron.local")
    tok_fail = client.post(f"/api/v1/donations/{did}/handover/token", headers={"X-CSRF-Token": d_csrf})
    assert tok_fail.status_code == 409


def test_lapsed_inspection_post_pass_reject_and_token_security(client: TestClient, test_env):
    did = _setup_claimed_assigned(client, test_env)
    clock = test_env["clock"]
    v1_csrf = login_client(client, "volunteer@asha.local")

    assert client.post(f"/api/v1/donations/{did}/arrive", headers={"X-CSRF-Token": v1_csrf}).status_code == 200
    p1 = client.post(f"/api/v1/donations/{did}/inspection", json=_pass_payload(), headers={"X-CSRF-Token": v1_csrf})
    assert p1.status_code == 200
    assert p1.json()["status"] == "INSPECTION_PASSED"

    # Advance 25 min (> INSPECTION_VALID_MIN=20) -> lapses back to CLAIMED
    clock.advance_minutes(25)
    with test_env["db_manager"].SessionLocal() as db:
        s = run_timeout_sweep(db, now=clock.now(), settings=test_env["settings"])
        assert s["lapsed_inspections"] == 1

    d_csrf = login_client(client, "donor@saffron.local")
    assert client.post(f"/api/v1/donations/{did}/handover/token", headers={"X-CSRF-Token": d_csrf}).status_code == 409

    # Reinspect & pass again
    v1_csrf = login_client(client, "volunteer@asha.local")
    p2 = client.post(f"/api/v1/donations/{did}/inspection", json=_pass_payload(), headers={"X-CSRF-Token": v1_csrf})
    assert p2.json()["status"] == "INSPECTION_PASSED"

    # Generate token #1, then replace with token #2 -> token #1 is invalid
    d_csrf = login_client(client, "donor@saffron.local")
    t1 = client.post(f"/api/v1/donations/{did}/handover/token", headers={"X-CSRF-Token": d_csrf}).json()
    t2 = client.post(f"/api/v1/donations/{did}/handover/token", headers={"X-CSRF-Token": d_csrf}).json()
    assert t1["qr_data_url"].startswith("data:image/png;base64,")

    v1_csrf = login_client(client, "volunteer@asha.local")
    # Superseded token #1 fails
    assert (
        client.post(
            f"/api/v1/donations/{did}/handover/verify",
            json={"code": t1["code"]},
            headers={"X-CSRF-Token": v1_csrf},
        ).status_code
        == 422
    )

    # 4 more wrong attempts lock the token (TOKEN_MAX_ATTEMPTS = 5)
    for _ in range(3):
        res_w = client.post(
            f"/api/v1/donations/{did}/handover/verify",
            json={"code": "WRONG1"},
            headers={"X-CSRF-Token": v1_csrf},
        )
        assert res_w.status_code == 422
    locked = client.post(
        f"/api/v1/donations/{did}/handover/verify",
        json={"code": "WRONG2"},
        headers={"X-CSRF-Token": v1_csrf},
    )
    assert locked.status_code == 423
    assert locked.json()["code"] == "TOKEN_LOCKED"

    # Generate token #3 and advance past TOKEN_TTL_MIN (10m) -> expired
    d_csrf = login_client(client, "donor@saffron.local")
    t3 = client.post(f"/api/v1/donations/{did}/handover/token", headers={"X-CSRF-Token": d_csrf}).json()
    clock.advance_minutes(11)
    v1_csrf = login_client(client, "volunteer@asha.local")
    exp = client.post(
        f"/api/v1/donations/{did}/handover/verify",
        json={"code": t3["code"]},
        headers={"X-CSRF-Token": v1_csrf},
    )
    assert exp.status_code == 410

    # Generate token #4 -> verify once -> repeat same verify is idempotent
    d_csrf = login_client(client, "donor@saffron.local")
    t4 = client.post(f"/api/v1/donations/{did}/handover/token", headers={"X-CSRF-Token": d_csrf}).json()
    v1_csrf = login_client(client, "volunteer@asha.local")
    ok = client.post(
        f"/api/v1/donations/{did}/handover/verify",
        json={"code": t4["qr_payload"]},
        headers={"X-CSRF-Token": v1_csrf},
    )
    assert ok.status_code == 200
    assert ok.json()["status"] == "PICKED_UP"

    idem = client.post(
        f"/api/v1/donations/{did}/handover/verify",
        json={"code": t4["code"]},
        headers={"X-CSRF-Token": v1_csrf},
    )
    assert idem.status_code == 200
    assert idem.json()["status"] == "PICKED_UP"
