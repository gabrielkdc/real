from __future__ import annotations

import asyncio
import json
import logging
import weakref
from typing import Any

from app.config import settings
from app.database import utc_now_iso
from app.services.background import spawn

logger = logging.getLogger("aegis.mqtt")

CONNECT_TIMEOUT_S = 2.0
ACK_TIMEOUT_S = 2.0


class _LoopState:
    """Latest-wins queue per zone. One instance per event loop, so nothing leaks across loops."""

    def __init__(self) -> None:
        self.pending: dict[str, tuple[str, str, str, int, str]] = {}
        self.workers: dict[str, asyncio.Task] = {}


_states: "weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, _LoopState]" = weakref.WeakKeyDictionary()


async def _zone_worker(state: _LoopState, zone_id: str) -> None:
    try:
        # No await between the emptiness check and the `finally`, so a publisher can never queue a job
        # right after the worker decided to exit: it either sees the worker (job gets picked up)
        # or finds none registered (and starts a new one).
        while zone_id in state.pending:
            topic, payload_json, host, port, command = state.pending.pop(zone_id)
            try:
                await asyncio.to_thread(_publish_sync, topic, payload_json, host, port)
                logger.info("Published MQTT message to %s (%s)", topic, command)
            except Exception as exc:
                logger.warning("MQTT publish failed for zone=%s (%s)", zone_id, type(exc).__name__)
    finally:
        state.workers.pop(zone_id, None)


def _publish_sync(topic: str, payload_json: str, host: str, port: int) -> None:
    """Blocking publish whose total runtime is bounded by connect_timeout + wait_for_publish."""
    import paho.mqtt.client as mqtt

    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
    client.connect_timeout = CONNECT_TIMEOUT_S
    client.connect(host, port, keepalive=5)
    client.loop_start()
    try:
        info = client.publish(topic, payload_json, qos=1, retain=False)
        info.wait_for_publish(timeout=ACK_TIMEOUT_S)
        if not info.is_published():
            raise TimeoutError("MQTT publish not acknowledged")
    finally:
        client.loop_stop()
        client.disconnect()


async def publish_iot_alarm(
    zone_id: str,
    *,
    exterior_lights_on: bool,
    community_siren_on: bool,
    emergency_id: str | None = None,
    command: str | None = None,
    timestamp_utc: str | None = None,
) -> bool:
    """Publish IoT alarm state to MQTT topic `aegis/zone/{zone_id}/alarm`.

    Fire-and-forget: queues the state for the zone worker. Returns False only if MQTT is unconfigured.
    """
    host = settings.mqtt_broker_host
    if not host:
        logger.debug("MQTT broker host not configured; skipping publish for zone=%s", zone_id)
        return False

    resolved_command = command or ("ACTIVATE" if (exterior_lights_on or community_siren_on) else "DEACTIVATE")
    topic = f"aegis/zone/{zone_id}/alarm"
    payload: dict[str, Any] = {
        "command": resolved_command,
        "emergency_id": emergency_id,
        "exterior_lights_on": exterior_lights_on,
        "community_siren_on": community_siren_on,
        "timestamp_utc": timestamp_utc or utc_now_iso(),
    }
    payload_json = json.dumps(payload)

    # Latest wins per zone: a stale ACTIVATE is replaced by a later DEACTIVATE instead of being sent after it,
    # and an outage leaves at most one in-flight plus one pending publish per zone. Zones do not block each other.
    # The thread itself is bounded by its socket timeouts, so it is never abandoned.
    state = _states.setdefault(asyncio.get_running_loop(), _LoopState())
    state.pending[zone_id] = (topic, payload_json, host, settings.mqtt_broker_port, resolved_command)
    if zone_id not in state.workers:
        state.workers[zone_id] = spawn(_zone_worker(state, zone_id))
    return True
