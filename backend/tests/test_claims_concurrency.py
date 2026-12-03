"""Tests for radius matching, filters, concurrent claims on SQLite WAL, timeout sweep, and cooldown."""

from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from io import BytesIO

from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import select

from app.db.models import Claim, Donation, Organization
from app.services.claim_service import run_timeout_sweep
from tests.conftest import login_client


def _clean_png() -> bytes:
    img = Image.new("RGB", (32, 32), color=(20, 83, 45))
    buf = BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _create_available_donation(client: TestClient, donor_csrf: str, now, **overrides) -> int:
    payload = {
        "food_name": "Fresh Vegetable Curry",
        "category": "Prepared Meals",
        "diet_type": "vegetarian",
        "storage_form": "PREPARED",
        "prepared_at": (now - timedelta(minutes=20)).isoformat(),
        "use_by_at": (now + timedelta(hours=6)).isoformat(),
        "storage_method": "cold",
        "temperature_c": 4.5,
        "temperature_unknown": False,
        "weight_kg": 15.0,
        "allergens": "None",
        "packaging_condition": "Sealed cambros",
        "pickup_address": "42 Residency Road",
        "pickup_area_hint": "Ashok Nagar",
        "pickup_lat": 12.9716,
        "pickup_lng": 77.5946,
        "pickup_window_start": now.isoformat(),
        "pickup_deadline": (now + timedelta(hours=3)).isoformat(),
    }
    payload.update(overrides)
    r = client.post("/api/v1/donations", json=payload, headers={"X-CSRF-Token": donor_csrf})
    assert r.status_code == 201, r.text
    did = r.json()["id"]
    up = client.post(
        f"/api/v1/donations/{did}/photo",
        files={"file": ("meal.png", _clean_png(), "image/png")},
        headers={"X-CSRF-Token": donor_csrf},
    )
    assert up.status_code == 200
    sub = client.post(f"/api/v1/donations/{did}/submit", headers={"X-CSRF-Token": donor_csrf})
    assert sub.status_code == 200
    assert sub.json()["status"] == "AVAILABLE"
    return did


def test_radius_matching_filters_and_unverified_refused(client: TestClient, test_env):
    login_client(client, "donor@saffron.local")
    # Default 5 km around 12.9716, 77.5946 -> 3 verified NGOs inside 5 km, 2 outside, 1 pending excluded
    res = client.get("/api/v1/ngos/nearby?lat=12.9716&lng=77.5946&radius_km=5")
    assert res.status_code == 200
    names = [n["name"] for n in res.json()]
    assert len(names) == 3
    assert all(n["straight_line_distance_km"] <= 5.0 for n in res.json())

    # Diet filter: non-vegetarian excludes Seva Care (veg/vegan) & Asha (veg/vegan/egg) -> only Navjeevan
    res_nv = client.get("/api/v1/ngos/nearby?lat=12.9716&lng=77.5946&radius_km=5&diet_type=non-vegetarian")
    assert [n["name"] for n in res_nv.json()] == ["Navjeevan Shelter Trust (Demo)"]

    # Capacity filter: weight 100 kg -> only Navjeevan (120 kg)
    res_cap = client.get("/api/v1/ngos/nearby?lat=12.9716&lng=77.5946&radius_km=5&weight_kg=100")
    assert [n["name"] for n in res_cap.json()] == ["Navjeevan Shelter Trust (Demo)"]

    # Unverified NGO refused on list and claim
    csrf_unverified = login_client(client, "pending.ngo@greenleaf.local")
    assert client.get("/api/v1/donations").status_code == 403
    donor_csrf = login_client(client, "donor@saffron.local")
    did = _create_available_donation(client, donor_csrf, test_env["clock"].now())
    csrf_unverified = login_client(client, "pending.ngo@greenleaf.local")
    claim_unv = client.post(
        f"/api/v1/donations/{did}/claim",
        json={"eta_minutes": 20},
        headers={"X-CSRF-Token": csrf_unverified},
    )
    assert claim_unv.status_code == 403
    assert claim_unv.json()["code"] == "ORG_UNVERIFIED"


def test_concurrent_claims_give_exact_single_winner(test_env):
    app = test_env["app"]
    now = test_env["clock"].now()
    with TestClient(app) as c_donor:
        d_csrf = login_client(c_donor, "donor@saffron.local")
        did = _create_available_donation(c_donor, d_csrf, now)

    with TestClient(app) as c1, TestClient(app) as c2:
        csrf1 = login_client(c1, "ngo@asha.local")
        csrf2 = login_client(c2, "ngo2@navjeevan.local")

        # Verify exact pickup_address is masked before claim
        pre = c1.get(f"/api/v1/donations/{did}")
        assert pre.status_code == 200
        assert pre.json()["pickup_address"] is None

        def do_claim(cli, tok):
            return cli.post(
                f"/api/v1/donations/{did}/claim",
                json={"eta_minutes": 25},
                headers={"X-CSRF-Token": tok},
            )

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(do_claim, c1, csrf1)
            f2 = pool.submit(do_claim, c2, csrf2)
            r1, r2 = f1.result(), f2.result()

        statuses = sorted([r1.status_code, r2.status_code])
        assert statuses == [200, 409]


def test_eta_limits_timeout_idempotency_cooldown_and_expired_unclaimable(client: TestClient, test_env):
    donor_csrf = login_client(client, "donor@saffron.local")
    clock = test_env["clock"]
    now = clock.now()
    did = _create_available_donation(client, donor_csrf, now)

    ngo_csrf = login_client(client, "ngo@asha.local")
    # ETA below min (5) or past deadline
    bad_low = client.post(
        f"/api/v1/donations/{did}/claim",
        json={"eta_minutes": 2},
        headers={"X-CSRF-Token": ngo_csrf},
    )
    assert bad_low.status_code == 422

    bad_late = client.post(
        f"/api/v1/donations/{did}/claim",
        json={"eta_minutes": 190},
        headers={"X-CSRF-Token": ngo_csrf},
    )
    assert bad_late.status_code == 422

    # Claim #1 with ETA=15 -> claim_deadline = now + 25m -> advance 30m -> timeout once
    ok1 = client.post(
        f"/api/v1/donations/{did}/claim",
        json={"eta_minutes": 15},
        headers={"X-CSRF-Token": ngo_csrf},
    )
    assert ok1.status_code == 200
    assert ok1.json()["pickup_address"] == "42 Residency Road"

    clock.advance_minutes(30)
    with test_env["db_manager"].SessionLocal() as db:
        s1 = run_timeout_sweep(db, now=clock.now(), settings=test_env["settings"])
        s2 = run_timeout_sweep(db, now=clock.now(), settings=test_env["settings"])
        assert s1["timed_out_claims"] == 1
        assert s2["timed_out_claims"] == 0
        d_obj = db.get(Donation, did)
        assert d_obj.status == "AVAILABLE"

    # Claim #2 -> timeout #2 -> triggers 60 min NGO cooldown
    ok2 = client.post(
        f"/api/v1/donations/{did}/claim",
        json={"eta_minutes": 15},
        headers={"X-CSRF-Token": ngo_csrf},
    )
    assert ok2.status_code == 200
    clock.advance_minutes(30)
    with test_env["db_manager"].SessionLocal() as db:
        run_timeout_sweep(db, now=clock.now(), settings=test_env["settings"])

    cooldown_resp = client.post(
        f"/api/v1/donations/{did}/claim",
        json={"eta_minutes": 15},
        headers={"X-CSRF-Token": ngo_csrf},
    )
    assert cooldown_resp.status_code == 403
    assert cooldown_resp.json()["code"] == "NGO_CLAIM_COOLDOWN"

    # Advance past pickup_deadline -> expired listing cannot be claimed
    clock.advance_minutes(200)
    ngo2_csrf = login_client(client, "ngo2@navjeevan.local")
    exp_claim = client.post(
        f"/api/v1/donations/{did}/claim",
        json={"eta_minutes": 15},
        headers={"X-CSRF-Token": ngo2_csrf},
    )
    assert exp_claim.status_code == 409
