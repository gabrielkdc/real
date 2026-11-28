"""Extension hooks for realtime broadcasts, Telegram/Twilio dispatch, and MQTT IoT.

Issue #3 wires concrete WebSocket Hub, Telegram/Twilio, and MQTT implementations
into `event_hooks` without modifying core REST route logic.
"""

from __future__ import annotations

import logging
from typing import Any

logger = logging.getLogger("aegis.hooks")


class EventHooks:
    async def on_emergency_created(self, payload: dict[str, Any]) -> None:
        logger.info("Hook on_emergency_created: emergency_id=%s", payload.get("emergency_id"))

    async def on_telemetry_added(self, payload: dict[str, Any]) -> None:
        logger.debug("Hook on_telemetry_added: emergency_id=%s", payload.get("emergency_id"))

    async def on_emergency_acknowledged(self, payload: dict[str, Any]) -> None:
        logger.info("Hook on_emergency_acknowledged: emergency_id=%s", payload.get("emergency_id"))

    async def on_coercion_detected(self, payload: dict[str, Any]) -> None:
        logger.warning("Hook on_coercion_detected: emergency_id=%s", payload.get("emergency_id"))

    async def on_emergency_resolved(self, payload: dict[str, Any]) -> None:
        logger.info("Hook on_emergency_resolved: emergency_id=%s", payload.get("emergency_id"))

    async def on_iot_updated(self, payload: dict[str, Any]) -> None:
        logger.info("Hook on_iot_updated: zone_id=%s", payload.get("zone_id"))


event_hooks = EventHooks()
