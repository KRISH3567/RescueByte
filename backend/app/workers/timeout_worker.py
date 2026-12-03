"""Single-process asyncio background worker for periodic timeout & retention sweeps."""

import asyncio
import logging

from app.clock import get_clock
from app.config import get_settings
from app.db.session import get_db_manager
from app.services.claim_service import run_timeout_sweep

logger = logging.getLogger("rescuebyte.worker")


async def timeout_sweep_loop(stop_event: asyncio.Event) -> None:
    settings = get_settings()
    interval = max(2, settings.timeout_sweep_interval_seconds)
    while not stop_event.is_set():
        try:
            with get_db_manager().SessionLocal() as db:
                run_timeout_sweep(db, now=get_clock().now(), settings=settings)
        except Exception as exc:
            logger.exception("Timeout sweep failed: %s", exc)
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=interval)
        except TimeoutError:
            continue
