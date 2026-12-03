"""Tests for delivery confirmation, impact accounting, timezone EOD reports, and CSV escaping."""

from datetime import UTC, datetime, timedelta
from io import BytesIO

from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import func, select

from app.db.models import ImpactEvent, User
from tests.conftest import login_client


def _clean_png() -> bytes:
    img = Image.new("RGB", (32, 32), color=(20, 83, 45))
    buf = BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _advance_to_picked_up(client: TestClient, test_env, food_name: str = "=SUM(1,2) Malicious Dish") -> int:
    now = test_env["clock"].now()
    d_csrf = login_client(client, "donor@saffron.local")
    r = client.post(
        "/api/v1/donations",
        json={
            "food_name": food_name,
            "category": "Prepared Meals",
            "diet_type": "vegetarian",
            "storage_form": "PREPARED",
            "prepared_at": (now - timedelta(minutes=10)).isoformat(),
            "use_by_at": (now + timedelta(hours=8)).isoformat(),
            "storage_method": "cold",
            "temperature_c": 4.0,
            "temperature_unknown": False,
            "weight_kg": 10.0,
            "allergens": "None",
            "packaging_condition": "Sealed",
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
        files={"file": ("f.png", _clean_png(), "image/png")},
        headers={"X-CSRF-Token": d_csrf},
    )
    client.post(f"/api/v1/donations/{did}/submit", headers={"X-CSRF-Token": d_csrf})

    ngo_csrf = login_client(client, "ngo@asha.local")
    client.post(f"/api/v1/donations/{did}/claim", json={"eta_minutes": 15}, headers={"X-CSRF-Token": ngo_csrf})
    with test_env["db_manager"].SessionLocal() as db:
        vol = db.scalar(select(User).where(User.email == "volunteer@asha.local"))
    client.post(
        f"/api/v1/donations/{did}/assign",
        json={"volunteer_user_id": vol.id},
        headers={"X-CSRF-Token": ngo_csrf},
    )
    v_csrf = login_client(client, "volunteer@asha.local")
    client.post(
        f"/api/v1/donations/{did}/inspection",
        json={
            "visual_ok": True,
            "odour_ok": True,
            "packaging_handling_ok": True,
            "label_complete_ok": True,
            "temperature_c": 4.2,
            "temperature_ok": True,
            "measured_weight_kg": 10.0,
            "fit_decision": "FIT_TO_EAT",
            "notes": "Clean",
        },
        headers={"X-CSRF-Token": v_csrf},
    )
    d_csrf = login_client(client, "donor@saffron.local")
    tok = client.post(f"/api/v1/donations/{did}/handover/token", headers={"X-CSRF-Token": d_csrf}).json()
    v_csrf = login_client(client, "volunteer@asha.local")
    client.post(
        f"/api/v1/donations/{did}/handover/verify",
        json={"code": tok["code"]},
        headers={"X-CSRF-Token": v_csrf},
    )
    return did


def test_delivery_impact_once_failed_adds_none_and_timezone_csv(client: TestClient, test_env):
    with test_env["db_manager"].SessionLocal() as db:
        initial_impact_count = db.scalar(select(func.count(ImpactEvent.id)))
        initial_kg = float(db.scalar(select(func.sum(ImpactEvent.rescued_weight_kg))) or 0.0)

    # Set clock to 2026-12-03 19:00 UTC -> 2026-12-04 00:30 Asia/Kolkata!
    test_env["clock"].set_time(datetime(2026, 12, 3, 19, 0, tzinfo=UTC))

    # 1. Failed delivery writes zero ImpactEvent
    did_fail = _advance_to_picked_up(client, test_env, food_name="+FormulaTest")
    ngo_csrf = login_client(client, "ngo@asha.local")
    fail_res = client.post(
        f"/api/v1/donations/{did_fail}/delivery",
        json={"outcome": "DELIVERY_FAILED", "failure_reason": "Container tipped during transit."},
        headers={"X-CSRF-Token": ngo_csrf},
    )
    assert fail_res.status_code == 200
    assert fail_res.json()["status"] == "DELIVERY_FAILED"

    with test_env["db_manager"].SessionLocal() as db:
        assert db.scalar(select(func.count(ImpactEvent.id))) == initial_impact_count

    # 2. Completed delivery writes ImpactEvent once; repeated confirm returns 409
    did_ok = _advance_to_picked_up(client, test_env, food_name="=CMD|calc")
    ngo_csrf = login_client(client, "ngo@asha.local")
    ok_res = client.post(
        f"/api/v1/donations/{did_ok}/delivery",
        json={"outcome": "COMPLETED", "received_weight_kg": 9.6, "condition_notes": "Intact"},
        headers={"X-CSRF-Token": ngo_csrf},
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["status"] == "COMPLETED"

    dup_res = client.post(
        f"/api/v1/donations/{did_ok}/delivery",
        json={"outcome": "COMPLETED", "received_weight_kg": 9.6},
        headers={"X-CSRF-Token": ngo_csrf},
    )
    assert dup_res.status_code == 409

    # Distribution & label
    dist_res = client.post(
        f"/api/v1/donations/{did_ok}/distribution",
        json={
            "distributed_qty_kg": 9.6,
            "distribution_area": "Ulsoor Night Shelter",
            "distributed_at": test_env["clock"].now().isoformat(),
        },
        headers={"X-CSRF-Token": ngo_csrf},
    )
    assert dist_res.status_code == 200
    lbl = client.get(f"/api/v1/donations/{did_ok}/label")
    assert lbl.status_code == 200
    assert lbl.json()["distribution_area"] == "Ulsoor Night Shelter"

    summary = client.get("/api/v1/dashboard/summary").json()
    assert summary["rescued_weight_kg"] == round(initial_kg + 9.6, 2)
    assert summary["co2e_avoided_kg"] is None
    assert summary["ml_status"] == "ML unavailable: rules-based mode"

    # EOD report for IST 2026-12-04 includes did_ok (created at 19:00 UTC Dec 3 = 00:30 IST Dec 4)
    rep_ist = client.get("/api/v1/reports/eod?date=2026-12-04&tz=Asia/Kolkata").json()
    ids_ist = [r["donation_id"] for r in rep_ist["rows"]]
    assert did_ok in ids_ist
    assert rep_ist["totals"]["total_rescued_kg"] == 9.6

    # CSV formula injection escaping
    csv_res = client.get("/api/v1/reports/eod.csv?date=2026-12-04&tz=Asia/Kolkata")
    assert csv_res.status_code == 200
    assert "'=CMD|calc" in csv_res.text
    assert "'+FormulaTest" in csv_res.text
