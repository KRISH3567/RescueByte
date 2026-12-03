"""Tests for SSE audience filtering, Last-Event-ID replay, demo guards, and full E2E flows."""

from datetime import timedelta
from io import BytesIO

from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import select

from app.api.deps import get_app_settings
from app.config import Settings
from app.db.models import User
from app.services.event_bus import fetch_events_since
from tests.conftest import login_client


def _clean_png() -> bytes:
    img = Image.new("RGB", (32, 32), color=(20, 83, 45))
    buf = BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_sse_replay_audience_filtering_and_no_sensitive_payloads(client: TestClient, test_env):
    with test_env["db_manager"].SessionLocal() as db:
        donor_org_id = db.scalar(select(User).where(User.email == "donor@saffron.local")).organization_id
        pending_org_id = db.scalar(select(User).where(User.email == "pending.ngo@greenleaf.local")).organization_id

    d_csrf = login_client(client, "donor@saffron.local")
    now = test_env["clock"].now()
    r = client.post(
        "/api/v1/donations",
        json={
            "food_name": "Idiyappam Pack",
            "category": "Prepared Meals",
            "diet_type": "vegan",
            "storage_form": "PREPARED",
            "prepared_at": (now - timedelta(minutes=10)).isoformat(),
            "use_by_at": (now + timedelta(hours=6)).isoformat(),
            "storage_method": "ambient",
            "temperature_c": 22.0,
            "temperature_unknown": False,
            "weight_kg": 6.0,
            "allergens": "None",
            "packaging_condition": "Sealed",
            "pickup_address": "TOP SECRET STREET 99",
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
        files={"file": ("idiyappam.png", _clean_png(), "image/png")},
        headers={"X-CSRF-Token": d_csrf},
    )
    client.post(f"/api/v1/donations/{did}/submit", headers={"X-CSRF-Token": d_csrf})

    with test_env["db_manager"].SessionLocal() as db:
        # Verified NGO sees events from sequence_id 0 without address leaks
        evts_verified = fetch_events_since(db, last_sequence_id=0, role="NGO_COORDINATOR", org_id=donor_org_id, org_verified=True)
        assert len(evts_verified) >= 2
        for e in evts_verified:
            assert "TOP SECRET STREET 99" not in str(e.payload_json)
            assert "pickup_address" not in e.payload_json

        # Unverified NGO sees ZERO events
        evts_unverified = fetch_events_since(db, last_sequence_id=0, role="NGO_COORDINATOR", org_id=pending_org_id, org_verified=False)
        assert evts_unverified == []

        # Replay with Last-Event-ID = first sequence returns only subsequent events
        first_id = evts_verified[0].sequence_id
        replayed = fetch_events_since(db, last_sequence_id=first_id, role="NGO_COORDINATOR", org_id=donor_org_id, org_verified=True)
        assert all(e.sequence_id > first_id for e in replayed)


def test_demo_reset_and_clock_refused_outside_demo_mode(client: TestClient, test_env):
    admin_csrf = login_client(client, "admin@rescuebyte.local")
    # In demo mode: clock advance & reset work
    clk_ok = client.post("/api/v1/demo/clock", json={"advance_minutes": 5}, headers={"X-CSRF-Token": admin_csrf})
    assert clk_ok.status_code == 200
    assert clk_ok.json()["clock_offset_minutes"] == 5

    rst_no_confirm = client.post("/api/v1/demo/reset", json={"confirm": False}, headers={"X-CSRF-Token": admin_csrf})
    assert rst_no_confirm.status_code == 422

    rst_ok = client.post("/api/v1/demo/reset", json={"confirm": True}, headers={"X-CSRF-Token": admin_csrf})
    assert rst_ok.status_code == 200
    assert rst_ok.json()["reset"] is True

    # Outside demo mode: both endpoints return 403 DEMO_DISABLED
    non_demo = Settings(
        demo_mode=False,
        database_url=test_env["settings"].database_url,
        demo_database_url=test_env["settings"].demo_database_url,
        upload_dir=test_env["settings"].upload_dir,
        session_secret=test_env["settings"].session_secret,
    )
    test_env["app"].dependency_overrides[get_app_settings] = lambda: non_demo
    assert client.post("/api/v1/demo/clock", json={"advance_minutes": 5}, headers={"X-CSRF-Token": admin_csrf}).status_code == 403
    assert client.post("/api/v1/demo/reset", json={"confirm": True}, headers={"X-CSRF-Token": admin_csrf}).status_code == 403
