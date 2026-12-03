"""Tests for health, readiness, authentication, CSRF, demo-switch, and model status."""

from fastapi.testclient import TestClient

from app.api.deps import get_app_settings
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
