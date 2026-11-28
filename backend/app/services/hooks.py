"""Concrete realtime hooks wiring WebSocket Hub, Telegram/Twilio, and MQTT IoT."""

from __future__ import annotations

import asyncio
import logging
from typing import Any

from app.database import db_session
from app.services.mqtt_client import publish_iot_alarm
from app.services.notifications import notify_coercion_detected, notify_emergency_created
from app.ws.hub import ws_hub

logger = logging.getLogger("aegis.hooks")


def _resolve_guardian_ids(user_id: str | None, zone_id: str | None = None) -> set[str]:
    guardians: set[str] = set()
    if not user_id and not zone_id:
        return guardians

    with db_session() as conn:
        if user_id:
            rows = conn.execute(
                """
                SELECT guardian_user_id FROM trusted_contacts
                WHERE owner_user_id = ? AND is_active = 1 AND guardian_user_id IS NOT NULL
                """,
                (user_id,),
            ).fetchall()
            for r in rows:
                if r["guardian_user_id"]:
                    guardians.add(str(r["guardian_user_id"]))

        if zone_id:
            zrows = conn.execute(
                """
                SELECT id FROM users
                WHERE role = 'GUARDIAN' AND neighborhood_zone_id = ?
                """,
                (zone_id,),
            ).fetchall()
            for r in zrows:
                guardians.add(str(r["id"]))

    return guardians


class EventHooks:
    async def on_emergency_created(self, payload: dict[str, Any]) -> None:
        guardian_ids = _resolve_guardian_ids(payload.get("user_id"), payload.get("iot_zone"))
        ws_data = {
            "emergency_id": payload["emergency_id"],
            "victim_alias": payload.get("victim_alias", ""),
            "trigger_type": payload["trigger_type"],
            "coercion_detected": bool(payload.get("coercion_detected", False)),
            "location": payload.get("location"),
            "ephemeral_token": payload["ephemeral_token"],
            "iot_zone": payload["iot_zone"],
            "confidence": payload.get("confidence", 1.0),
            "created_at": payload.get("created_at"),
        }

        tasks = [
            ws_hub.broadcast_event(
                "emergency.created",
                ws_data,
                guardian_ids=guardian_ids,
                ephemeral_token=payload.get("ephemeral_token"),
            )
        ]

        send_text = bool(payload.get("send_text", True))
        if send_text:
            tasks.append(notify_emergency_created(payload))

        results = await asyncio.gather(*tasks, return_exceptions=True)
        for res in results:
            if isinstance(res, Exception):
                logger.warning("on_emergency_created task failed: %s", res)

    async def on_audio_chunk_uploaded(self, payload: dict[str, Any]) -> None:
        guardian_ids = _resolve_guardian_ids(payload.get("user_id"), payload.get("iot_zone"))
        ws_data = {
            "emergency_id": payload["emergency_id"],
            "seq": payload["seq"],
            "url": payload["url"],
            "duration_ms": payload["duration_ms"],
        }
        await ws_hub.broadcast_event(
            "emergency.audio_chunk",
            ws_data,
            guardian_ids=guardian_ids,
            ephemeral_token=payload.get("ephemeral_token"),
        )

    async def on_telemetry_added(self, payload: dict[str, Any]) -> None:
        guardian_ids = _resolve_guardian_ids(payload.get("user_id"), payload.get("iot_zone"))
        ws_data = {
            "emergency_id": payload["emergency_id"],
            "lat": payload["lat"],
            "lng": payload["lng"],
            "battery_pct": payload.get("battery_pct"),
            "accuracy_m": payload.get("accuracy_m"),
            "recorded_at": payload.get("recorded_at"),
        }
        await ws_hub.broadcast_event(
            "emergency.telemetry",
            ws_data,
            guardian_ids=guardian_ids,
            ephemeral_token=payload.get("ephemeral_token"),
        )

    async def on_emergency_acknowledged(self, payload: dict[str, Any]) -> None:
        guardian_ids = _resolve_guardian_ids(payload.get("user_id"), payload.get("iot_zone"))
        ws_data = {
            "emergency_id": payload["emergency_id"],
            "status": "ACKNOWLEDGED",
            "acknowledged_by": payload.get("acknowledged_by"),
            "acknowledged_at": payload.get("acknowledged_at"),
        }
        await ws_hub.broadcast_event(
            "emergency.acknowledged",
            ws_data,
            guardian_ids=guardian_ids,
            ephemeral_token=payload.get("ephemeral_token"),
        )

    async def on_coercion_detected(self, payload: dict[str, Any]) -> None:
        guardian_ids = _resolve_guardian_ids(payload.get("user_id"), payload.get("iot_zone"))
        ws_data = {
            "emergency_id": payload["emergency_id"],
            "coercion_detected": True,
            "message": payload.get("message", "Intento de cancelación bajo coacción detectado"),
        }
        results = await asyncio.gather(
            ws_hub.broadcast_event(
                "emergency.coercion",
                ws_data,
                guardian_ids=guardian_ids,
                ephemeral_token=payload.get("ephemeral_token"),
            ),
            notify_coercion_detected(payload),
            return_exceptions=True,
        )
        for res in results:
            if isinstance(res, Exception):
                logger.warning("on_coercion_detected task failed: %s", res)

    async def on_emergency_resolved(self, payload: dict[str, Any]) -> None:
        guardian_ids = _resolve_guardian_ids(payload.get("user_id"), payload.get("iot_zone"))
        ws_data = {
            "emergency_id": payload["emergency_id"],
            "status": "RESOLVED",
        }
        await ws_hub.broadcast_event(
            "emergency.resolved",
            ws_data,
            guardian_ids=guardian_ids,
            ephemeral_token=payload.get("ephemeral_token"),
        )

    async def on_iot_updated(self, payload: dict[str, Any]) -> None:
        zone_id = payload["zone_id"]
        guardian_ids = _resolve_guardian_ids(None, zone_id)
        ws_data = {
            "zone_id": zone_id,
            "exterior_lights_on": bool(payload["exterior_lights_on"]),
            "community_siren_on": bool(payload["community_siren_on"]),
        }
        results = await asyncio.gather(
            ws_hub.broadcast_event(
                "iot.updated",
                ws_data,
                guardian_ids=guardian_ids,
            ),
            publish_iot_alarm(
                zone_id,
                exterior_lights_on=bool(payload["exterior_lights_on"]),
                community_siren_on=bool(payload["community_siren_on"]),
                emergency_id=payload.get("emergency_id"),
                command=payload.get("command"),
                timestamp_utc=payload.get("updated_at"),
            ),
            return_exceptions=True,
        )
        for res in results:
            if isinstance(res, Exception):
                logger.warning("on_iot_updated task failed: %s", res)


event_hooks = EventHooks()
