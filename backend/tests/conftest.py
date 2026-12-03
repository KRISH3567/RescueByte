"""Shared pytest fixtures: file-backed SQLite WAL DB, injectable FixedClock, and TestClient."""

from datetime import UTC, datetime
from pathlib import Path

from fastapi.testclient import TestClient
import pytest

from app.api.deps import get_app_clock, get_app_settings
from app.clock import FixedClock
from app.config import Settings
from app.db.seed import DEMO_PASSWORD, ensure_schema, seed_demo_data
from app.db.session import get_db_manager
from app.main import create_app
from app.services.auth_service import get_rate_limiter


@pytest.fixture()
def test_env(tmp_path: Path):
    db_file = tmp_path / "test_rescuebyte.db"
    upload_dir = tmp_path / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    settings = Settings(
        demo_mode=True,
        database_url=f"sqlite:///{db_file.as_posix()}",
        demo_database_url=f"sqlite:///{db_file.as_posix()}",
        upload_dir=str(upload_dir),
        session_secret="test-secret-32-bytes-long-rescuebyte",
        ai_provider="fallback",
        aws_bearer_token_bedrock="",
        gemini_api_key="",
    )
    clock = FixedClock(datetime(2026, 12, 3, 9, 0, 0, tzinfo=UTC))
    get_rate_limiter().reset()

    db_manager = get_db_manager()
    db_manager.settings = settings
    db_manager.reconfigure(settings.active_database_url)
    ensure_schema(db_manager)
    with db_manager.SessionLocal() as db:
        seed_demo_data(db, clock=clock, settings=settings, force_reset=True)

    app = create_app()
    app.dependency_overrides[get_app_settings] = lambda: settings
    app.dependency_overrides[get_app_clock] = lambda: clock

    yield {"app": app, "settings": settings, "clock": clock, "db_manager": db_manager, "upload_dir": upload_dir}

    db_manager.engine.dispose()


@pytest.fixture()
def client(test_env):
    with TestClient(test_env["app"]) as c:
        yield c


def login_client(client: TestClient, email: str, password: str = DEMO_PASSWORD) -> str:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["csrf_token"]
