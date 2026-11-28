"""Fire-and-forget tasks that keep strong references and never leak details into logs."""

from __future__ import annotations

import asyncio
import logging
from typing import Coroutine

logger = logging.getLogger("aegis.background")

_tasks: set[asyncio.Task] = set()


async def _guard(coro: Coroutine) -> None:
    try:
        await coro
    except asyncio.CancelledError:
        raise
    except Exception as exc:  # log the type only: messages can carry URLs, tokens or phones
        logger.warning("Background task failed (%s)", type(exc).__name__)


def spawn(coro: Coroutine) -> asyncio.Task:
    task = asyncio.get_running_loop().create_task(_guard(coro))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    return task


async def drain(timeout: float = 8.0) -> None:
    """Shutdown: wait up to `timeout` in total for in-flight tasks (including ones spawned meanwhile),
    then cancel what is left and wait for the cancellations to land."""
    loop = asyncio.get_running_loop()
    deadline = loop.time() + timeout

    def pending() -> set[asyncio.Task]:
        return {t for t in _tasks if t.get_loop() is loop and not t.done()}

    while (live := pending()) and loop.time() < deadline:
        await asyncio.wait(live, timeout=deadline - loop.time())
    if live := pending():
        for task in live:
            task.cancel()
        await asyncio.gather(*live, return_exceptions=True)
