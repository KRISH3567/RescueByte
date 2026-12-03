"""Tests for health, readiness, authentication, CSRF, demo-switch, and model status."""

from fastapi.testclient import TestClient

from app.api.deps import get_app_clock, get_app_settings
from app.config import Settings
from tests.conftest import login_client


def test_health_and_ready(client: TestClient):
    h = client.get("/api/v1/health")
    assert h.status_code == 200
    assert h.json() == {"status": "ok"}

    r = client.get("/api/v1/ready")
    assert r.status_code == 200
    assert r.json() == {"status": "ready"}


def test_login_me_csrf_and_logout(client: TestClient):
    unauth = client.get("/api/v1/auth/me")
    assert unauth.status_code == 401
    assert unauth.json()["code"] == "UNAUTHENTICATED"

    bad = client.post("/api/v1/auth/login", json={"email": "donor@saffron.local", "password": "wrong"})
    assert bad.status_code == 401

    csrf = login_client(client, "donor@saffron.local")
    me = client.get("/api/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["user"]["role"] == "DONOR"
    assert me.json()["demo_mode"] is True

    # Logout without CSRF fails with 403
    no_csrf = client.post("/api/v1/auth/logout")
    assert no_csrf.status_code == 403
    assert no_csrf.json()["code"] == "CSRF_INVALID"

    ok_logout = client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})
    assert ok_logout.status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401


def test_demo_switch_blocked_outside_demo_mode(test_env):
    non_demo_settings = Settings(
        demo_mode=False,
        database_url=test_env["settings"].database_url,
        demo_database_url=test_env["settings"].demo_database_url,
        upload_dir=test_env["settings"].upload_dir,
        session_secret=test_env["settings"].session_secret,
    )
    test_env["app"].dependency_overrides[get_app_settings] = lambda: non_demo_settings
    with TestClient(test_env["app"]) as c:
        res = c.post("/api/v1/auth/demo-switch", json={"email": "admin@rescuebyte.local"})
        assert res.status_code == 403
        assert res.json()["code"] == "DEMO_DISABLED"


def test_model_status_requires_auth_and_reports_fallback(client: TestClient):
    assert client.get("/api/v1/system/model-status").status_code == 401
    login_client(client, "donor@saffron.local")
    res = client.get("/api/v1/system/model-status")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "FALLBACK"
    assert data["ml_status"] == "ML unavailable: rules-based mode"


def test_public_overview_sanitized_and_seed_accounts_only(tmp_path):
    from datetime import UTC, datetime

    from sqlalchemy import func, select

    from app.clock import FixedClock
    from app.db.models import Donation, ImpactEvent, Organization, User
    from app.db.seed import ensure_schema, seed_accounts_only
    from app.db.session import get_db_manager
    from app.main import create_app

    db_file = tmp_path / "clean_prod.db"
    upload_dir = tmp_path / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    clean_settings = Settings(
        demo_mode=False,
        database_url=f"sqlite:///{db_file.as_posix()}",
        demo_database_url=f"sqlite:///{db_file.as_posix()}",
        upload_dir=str(upload_dir),
        session_secret="test-secret-32-bytes-long-rescuebyte",
        ai_provider="fallback",
        gemini_api_key="",
    )
    clock = FixedClock(datetime(2026, 12, 3, 9, 0, 0, tzinfo=UTC))
    db_manager = get_db_manager()
    db_manager.settings = clean_settings
    db_manager.reconfigure(clean_settings.active_database_url)
    ensure_schema(db_manager)
    with db_manager.SessionLocal() as db:
        seed_accounts_only(db, clock=clock)
        assert db.scalar(select(func.count(Donation.id))) == 0
        assert db.scalar(select(func.count(ImpactEvent.id))) == 0
        assert db.scalar(select(func.count(Organization.id))) == 4
        assert db.scalar(select(func.count(User.id))) == 5

    app = create_app()
    app.dependency_overrides[get_app_settings] = lambda: clean_settings
    app.dependency_overrides[get_app_clock] = lambda: clock
    try:
        with TestClient(app) as c:
            res = c.get("/api/v1/public/overview")
            assert res.status_code == 200
            body = res.json()
            assert body["verified_ngos_count"] == 2
            assert body["available_listings"] == []
            assert body["summary"]["rescued_weight_kg"] == 0.0
            assert body["model_status"]["demo_mode"] is False
            for item in body["available_listings"]:
                assert "pickup_address" not in item
    finally:
        db_manager.engine.dispose()
