"""FastAPI application factory, startup secret enforcement, security headers, and lifespan."""

import asyncio
from contextlib import asynccontextmanager
import logging
import re
import uuid

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api import admin, auth, demo, donation_actions, donations, events, health, ngos, payments, reports, rescue_passes
from app.api.deps import get_app_clock, get_app_settings
from app.clock import get_clock
from app.config import get_settings
from app.db.seed import ensure_schema, seed_accounts_only, seed_demo_data
from app.db.session import get_db_manager
from app.schemas.common import AppError, ErrorResponse
from app.services.claim_service import run_timeout_sweep
from app.workers.timeout_worker import timeout_sweep_loop

logger = logging.getLogger("rescuebyte")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")

_DEFAULT_DEV_SECRET = "dev-insecure-change-me-in-env-32bytes"


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = app.dependency_overrides.get(get_app_settings, get_settings)()
    if settings.app_env == "production":
        if settings.session_secret == _DEFAULT_DEV_SECRET or len(settings.session_secret) < 32:
            raise RuntimeError("PRODUCTION_SECRET_ERROR: Strong SESSION_SECRET (>=32 bytes) required when APP_ENV=production.")
        if settings.active_database_url.startswith("sqlite"):
            logger.warning("PRODUCTION_PERSISTENCE_WARNING: SQLite active in production; configure PostgreSQL DATABASE_URL for durable storage.")
        if not settings.smtp_host.strip():
            logger.warning("PRODUCTION_SMTP_WARNING: SMTP_HOST not set; owner alerts fall back to mailto links.")

    clock = app.dependency_overrides.get(get_app_clock, get_clock)()
    settings.upload_path.mkdir(parents=True, exist_ok=True)
    db_manager = get_db_manager()
    ensure_schema(db_manager)
    with db_manager.SessionLocal() as db:
        if settings.demo_mode:
            seed_demo_data(db, clock=clock, settings=settings)
        else:
            seed_accounts_only(db, clock=clock, settings=settings)

    with db_manager.SessionLocal() as db:
        run_timeout_sweep(db, now=clock.now(), settings=settings)

    stop_event = asyncio.Event()
    worker_task = asyncio.create_task(timeout_sweep_loop(stop_event, clock=clock, settings=settings))
    try:
        yield
    finally:
        stop_event.set()
        worker_task.cancel()
        try:
            await worker_task
        except asyncio.CancelledError:
            pass


def create_app() -> FastAPI:
    settings = get_settings()
    is_prod = settings.app_env == "production"
    app = FastAPI(
        title="RescueByte API",
        version=settings.policy_version,
        lifespan=lifespan,
        docs_url=None if is_prod else "/docs",
        redoc_url=None,
        openapi_url=None if is_prod else "/openapi.json",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-CSRF-Token", "Last-Event-ID"],
    )

    @app.middleware("http")
    async def request_context_middleware(request: Request, call_next):
        raw_id = request.headers.get("X-Request-ID", "")
        safe_id = re.sub(r"[^A-Za-z0-9._-]", "", raw_id)[:64]
        request_id = safe_id or str(uuid.uuid4())
        request.state.request_id = request_id
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(self)"
        return response

    @app.exception_handler(AppError)
    async def app_error_handler(request: Request, exc: AppError):
        req_id = getattr(request.state, "request_id", "")
        payload = ErrorResponse(
            code=exc.code,
            message=exc.message,
            field_errors=exc.field_errors,
            request_id=req_id,
        )
        return JSONResponse(status_code=exc.status_code, content=payload.model_dump())

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(request: Request, exc: RequestValidationError):
        req_id = getattr(request.state, "request_id", "")
        field_errors: dict[str, list[str]] = {}
        for err in exc.errors():
            loc = ".".join(str(p) for p in err.get("loc", []) if p != "body") or "request"
            field_errors.setdefault(loc, []).append(err.get("msg", "Invalid value"))
        payload = ErrorResponse(
            code="VALIDATION_ERROR",
            message="One or more fields failed validation.",
            field_errors=field_errors,
            request_id=req_id,
        )
        return JSONResponse(status_code=422, content=payload.model_dump())

    @app.exception_handler(StarletteHTTPException)
    async def http_error_handler(request: Request, exc: StarletteHTTPException):
        req_id = getattr(request.state, "request_id", "")
        payload = ErrorResponse(
            code=f"HTTP_{exc.status_code}",
            message=str(exc.detail),
            field_errors={},
            request_id=req_id,
        )
        return JSONResponse(status_code=exc.status_code, content=payload.model_dump())

    @app.exception_handler(Exception)
    async def unhandled_error_handler(request: Request, exc: Exception):
        req_id = getattr(request.state, "request_id", "")
        logger.exception("Unhandled error request_id=%s", req_id, exc_info=exc)
        payload = ErrorResponse(
            code="INTERNAL_ERROR",
            message="An unexpected error occurred.",
            field_errors={},
            request_id=req_id,
        )
        return JSONResponse(status_code=500, content=payload.model_dump())

    api_prefix = "/api/v1"
    app.include_router(health.router, prefix=api_prefix)
    app.include_router(auth.router, prefix=api_prefix)
    app.include_router(donations.router, prefix=api_prefix)
    app.include_router(donation_actions.router, prefix=api_prefix)
    app.include_router(payments.router, prefix=api_prefix)
    app.include_router(rescue_passes.router, prefix=api_prefix)
    app.include_router(ngos.router, prefix=api_prefix)
    app.include_router(events.router, prefix=api_prefix)
    app.include_router(admin.router, prefix=api_prefix)
    app.include_router(reports.router, prefix=api_prefix)
    app.include_router(demo.router, prefix=api_prefix)
    return app


app = create_app()
