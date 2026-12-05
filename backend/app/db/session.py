"""SQLAlchemy engine and session management with SQLite WAL + busy_timeout."""

from collections.abc import Generator
from pathlib import Path

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.config import Settings, get_settings


def _normalize_database_url(database_url: str) -> str:
    if database_url.startswith("postgres://"):
        return "postgresql+psycopg://" + database_url.removeprefix("postgres://")
    if database_url.startswith("postgresql://"):
        return "postgresql+psycopg://" + database_url.removeprefix("postgresql://")
    return database_url


def _ensure_sqlite_dir(database_url: str) -> None:
    if database_url.startswith("sqlite:///") and ":memory:" not in database_url:
        raw_path = database_url.removeprefix("sqlite:///")
        Path(raw_path).parent.mkdir(parents=True, exist_ok=True)


def build_engine(database_url: str) -> Engine:
    normalized_url = _normalize_database_url(database_url)
    _ensure_sqlite_dir(normalized_url)
    connect_args = {}
    if normalized_url.startswith("sqlite"):
        connect_args = {"check_same_thread": False, "timeout": 30.0}

    pool_kwargs: dict[str, int | bool] = {}
    if normalized_url.startswith("sqlite:///") and ":memory:" not in normalized_url:
        pool_kwargs = {"pool_size": 20, "max_overflow": 40}
    elif normalized_url.startswith("postgresql"):
        pool_kwargs = {"pool_size": 10, "max_overflow": 20, "pool_pre_ping": True}

    engine = create_engine(normalized_url, connect_args=connect_args, future=True, **pool_kwargs)

    if normalized_url.startswith("sqlite"):
        @event.listens_for(engine, "connect")
        def _set_sqlite_pragmas(dbapi_connection, _connection_record) -> None:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA journal_mode=WAL;")
            cursor.execute("PRAGMA busy_timeout=5000;")
            cursor.execute("PRAGMA foreign_keys=ON;")
            cursor.execute("PRAGMA synchronous=NORMAL;")
            cursor.close()

    return engine


class DatabaseManager:
    """Holds the active engine and session factory so tests and reset can swap cleanly."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self.engine = build_engine(self.settings.active_database_url)
        self.SessionLocal = sessionmaker(
            bind=self.engine,
            autoflush=False,
            autocommit=False,
            expire_on_commit=False,
            class_=Session,
        )

    def reconfigure(self, database_url: str) -> None:
        self.engine.dispose()
        self.engine = build_engine(database_url)
        self.SessionLocal.configure(bind=self.engine)


_db_manager: DatabaseManager | None = None


def get_db_manager() -> DatabaseManager:
    global _db_manager
    if _db_manager is None:
        _db_manager = DatabaseManager(get_settings())
    return _db_manager


def get_db() -> Generator[Session, None, None]:
    db = get_db_manager().SessionLocal()
    try:
        yield db
    finally:
        db.close()
