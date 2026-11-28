from __future__ import annotations

import asyncio
import logging
from collections import defaultdict
from typing import Any, Iterable

from fastapi import WebSocket

logger = logging.getLogger("aegis.ws")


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

    def disconnect_monitor(self, websocket: WebSocket) -> None:
        self._monitors.discard(websocket)

    async def connect_guardian(self, user_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._guardians[user_id].add(websocket)
        logger.info("Guardian WS connected: user_id=%s", user_id)

    def disconnect_guardian(self, user_id: str, websocket: WebSocket) -> None:
        sockets = self._guardians.get(user_id)
        if sockets is not None:
            sockets.discard(websocket)
            if not sockets:
                self._guardians.pop(user_id, None)

    async def connect_live(self, token: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._live_viewers[token].add(websocket)

    def disconnect_live(self, token: str, websocket: WebSocket) -> None:
        sockets = self._live_viewers.get(token)
        if sockets is not None:
            sockets.discard(websocket)
            if not sockets:
                self._live_viewers.pop(token, None)

    async def _send_many(self, sockets: Iterable[WebSocket], envelope: dict[str, Any]) -> list[WebSocket]:
        targets = list(sockets)
        if not targets:
            return []

        async def _safe_send(ws: WebSocket) -> WebSocket | None:
            try:
                await ws.send_json(envelope)
                return None
            except Exception:
                return ws

        results = await asyncio.gather(*(_safe_send(ws) for ws in targets), return_exceptions=False)
        return [ws for ws in results if ws is not None]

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

        dead_monitors = await self._send_many(self._monitors, envelope)
        for ws in dead_monitors:
            self._monitors.discard(ws)

        target_guardian_ids: set[str]
        if include_all_guardians:
            target_guardian_ids = set(self._guardians.keys())
        else:
            target_guardian_ids = set(guardian_ids or ())

        for gid in target_guardian_ids:
            sockets = self._guardians.get(gid)
            if not sockets:
                continue
            dead = await self._send_many(sockets, envelope)
            for ws in dead:
                self.disconnect_guardian(gid, ws)

        if ephemeral_token and ephemeral_token in self._live_viewers:
            dead_live = await self._send_many(self._live_viewers[ephemeral_token], envelope)
            for ws in dead_live:
                self.disconnect_live(ephemeral_token, ws)


ws_hub = WebSocketHub()
