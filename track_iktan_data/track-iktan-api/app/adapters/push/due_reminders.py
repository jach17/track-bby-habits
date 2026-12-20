"""Tarea de fondo: cada cierto tiempo avisa a los miembros de los recordatorios que llegaron a su hora."""

import asyncio
import contextlib
import logging
from typing import Any

from app.adapters.postgres.space_repository import SqlDeviceTokenRepository
from app.adapters.postgres.sync_store import SqlSyncStore
from app.application.spaces import NotifyDueReminders
from app.logging_config import kv, request_id_var

log = logging.getLogger("app.reminders")

INTERVAL_SECONDS = 30


async def run_once(state: Any) -> int:
    async with state.sessionmaker() as session:
        uc = NotifyDueReminders(
            SqlSyncStore(session), SqlDeviceTokenRepository(session), state.push_messenger, state.clock
        )
        return await uc.execute()


async def due_reminders_loop(state: Any, interval: float = INTERVAL_SECONDS) -> None:
    request_id_var.set("due-reminders")
    log.info("vigilando recordatorios vencidos %s", kv(every_s=interval))
    while True:
        try:
            delivered = await run_once(state)
            if delivered:
                log.info("recordatorios vencidos avisados %s", kv(delivered_devices=delivered))
        except Exception:
            log.exception("falló la revisión de recordatorios vencidos")
        await asyncio.sleep(interval)


@contextlib.asynccontextmanager
async def due_reminders_task(state: Any):
    """Solo corre si hay avisos push configurados."""
    if state.push_messenger is None:
        yield
        return
    task = asyncio.create_task(due_reminders_loop(state))
    try:
        yield
    finally:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task
