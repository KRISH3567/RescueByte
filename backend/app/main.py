"""FastAPI application factory, security headers, unified error handlers, and lifespan."""

import asyncio
from contextlib import asynccontextmanager
import logging
import uuid

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api import admin, auth, demo, donation_actions, donations, events, health, ngos, reports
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


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = app.dependency_overrides.get(get_app_settings, get_settings)()
    clock = app.dependency_overrides.get(get_app_clock, get_clock)()
    settings.upload_path.mkdir(parents=True, exist_ok=True)
    db_manager = get_db_manager()
    ensure_schema(db_manager)
    with db_manager.SessionLocal() as db:
        if settings.demo_mode:
            seed_demo_data(db, clock=clock, settings=settings)
        else:
            seed_accounts_only(db)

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
    app = FastAPI(
        title="RescueByte API",
        version=settings.policy_version,
        lifespan=lifespan,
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
        request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        request.state.request_id = request_id
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["X-Frame-Options"] = "SAMEORIGIN"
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
    app.include_router(ngos.router, prefix=api_prefix)
    app.include_router(events.router, prefix=api_prefix)
    app.include_router(admin.router, prefix=api_prefix)
    app.include_router(reports.router, prefix=api_prefix)
    app.include_router(demo.router, prefix=api_prefix)
    return app


app = create_app()
