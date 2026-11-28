from __future__ import annotations

import asyncio
import logging
from collections import defaultdict
from functools import partial
from typing import Any, Callable, Iterable

from fastapi import WebSocket

from app.services.background import spawn

logger = logging.getLogger("aegis.ws")

SEND_TIMEOUT_S = 1.0


async def _close_quietly(ws: WebSocket) -> None:
    try:
        await asyncio.wait_for(ws.close(), timeout=SEND_TIMEOUT_S)
    except Exception:
        pass  # already gone or unresponsive: the hub no longer references it


class WebSocketHub:
    """In-memory pub/sub hub for Central Monitor, Guardian devices, and /live/[token] viewers."""

    def __init__(self) -> None:
        self._monitors: set[WebSocket] = set()
        self._guardians: dict[str, set[WebSocket]] = defaultdict(set)
        self._live_viewers: dict[str, set[WebSocket]] = defaultdict(set)

    async def connect_monitor(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self._monitors.add(websocket)
        logger.info("Monitor WS connected (total=%d)", len(self._monitors))

    def disconnect_monitor(self, websocket: WebSocket) -> bool:
        removed = websocket in self._monitors
        self._monitors.discard(websocket)
        return removed

    async def connect_guardian(self, user_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._guardians[user_id].add(websocket)
        logger.info("Guardian WS connected: user_id=%s", user_id)

    def disconnect_guardian(self, user_id: str, websocket: WebSocket) -> bool:
        sockets = self._guardians.get(user_id)
        if sockets is None or websocket not in sockets:
            return False
        sockets.discard(websocket)
        if not sockets:
            self._guardians.pop(user_id, None)
        return True

    async def connect_live(self, token: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._live_viewers[token].add(websocket)

    def disconnect_live(self, token: str, websocket: WebSocket) -> bool:
        sockets = self._live_viewers.get(token)
        if sockets is None or websocket not in sockets:
            return False
        sockets.discard(websocket)
        if not sockets:
            self._live_viewers.pop(token, None)
        return True

    async def _send_one(self, ws: WebSocket, envelope: dict[str, Any], drop: Callable[[], bool]) -> None:
        try:
            await asyncio.wait_for(ws.send_json(envelope), timeout=SEND_TIMEOUT_S)
        except Exception:
            # Dead or stalled client: drop it and close in the background so it reconnects.
            if drop():  # only the call that actually removed the socket closes it (no double close)
                spawn(_close_quietly(ws))

    async def broadcast_event(
        self,
        event: str,
        data: dict[str, Any],
        *,
        guardian_ids: Iterable[str] | None = None,
        ephemeral_token: str | None = None,
        include_all_guardians: bool = False,
    ) -> None:
        envelope = {"event": event, "data": data}

        # Snapshot every recipient set first, then send to all of them concurrently,
        # so one stalled socket delays neither the others nor the request for more than SEND_TIMEOUT_S.
        sends = [
            self._send_one(ws, envelope, partial(self.disconnect_monitor, ws)) for ws in list(self._monitors)
        ]
        gids = list(self._guardians) if include_all_guardians else set(guardian_ids or ())
        for gid in gids:
            for ws in list(self._guardians.get(gid, ())):
                sends.append(self._send_one(ws, envelope, partial(self.disconnect_guardian, gid, ws)))
        if ephemeral_token:
            for ws in list(self._live_viewers.get(ephemeral_token, ())):
                sends.append(self._send_one(ws, envelope, partial(self.disconnect_live, ephemeral_token, ws)))
        if sends:
            await asyncio.gather(*sends)


ws_hub = WebSocketHub()
