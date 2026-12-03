"""Single-process asyncio background worker for periodic timeout & retention sweeps."""

import asyncio
import logging

from app.clock import get_clock
from app.config import get_settings
from app.db.session import get_db_manager
from app.services.claim_service import run_timeout_sweep

logger = logging.getLogger("rescuebyte.worker")


async def timeout_sweep_loop(
    stop_event: asyncio.Event,
    *,
    clock=None,
    settings=None,
) -> None:
    cfg = settings or get_settings()
    clk = clock or get_clock()
    interval = max(2, cfg.timeout_sweep_interval_seconds)
    while not stop_event.is_set():
        try:
            with get_db_manager().SessionLocal() as db:
                run_timeout_sweep(db, now=clk.now(), settings=cfg)
        except Exception as exc:
            logger.exception("Timeout sweep failed: %s", exc)
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=interval)
        except TimeoutError:
            continue
