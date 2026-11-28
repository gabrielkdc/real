from __future__ import annotations

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.database import db_session
from app.ws.hub import ws_hub

router = APIRouter(tags=["websockets"])


async def _keepalive_loop(websocket: WebSocket) -> None:
    while True:
        message = await websocket.receive()
        if message["type"] == "websocket.disconnect":
            return
        text = message.get("text")  # binary frames carry no text: ignore them
        if text is not None and text.strip().lower() == "ping":
            try:
                await websocket.send_json({"event": "pong", "data": {}})
            except Exception:  # socket already closed (e.g. dropped by the hub)
                return


@router.websocket("/ws/monitor")
async def ws_monitor(websocket: WebSocket) -> None:
    await ws_hub.connect_monitor(websocket)
    try:
        await _keepalive_loop(websocket)
    except WebSocketDisconnect:
        pass
    finally:
        ws_hub.disconnect_monitor(websocket)


@router.websocket("/ws/guardian/{user_id}")
async def ws_guardian(websocket: WebSocket, user_id: str) -> None:
    await ws_hub.connect_guardian(user_id, websocket)
    try:
        await _keepalive_loop(websocket)
    except WebSocketDisconnect:
        pass
    finally:
        ws_hub.disconnect_guardian(user_id, websocket)


@router.websocket("/ws/live/{token}")
async def ws_live(websocket: WebSocket, token: str) -> None:
    with db_session() as conn:
        row = conn.execute(
            "SELECT id FROM emergencies WHERE ephemeral_token = ?", (token,)
        ).fetchone()
    if not row:
        await websocket.close(code=4404)
        return

    await ws_hub.connect_live(token, websocket)
    try:
        await _keepalive_loop(websocket)
    except WebSocketDisconnect:
        pass
    finally:
        ws_hub.disconnect_live(token, websocket)
