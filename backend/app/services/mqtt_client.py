from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

from app.config import settings
from app.database import utc_now_iso

logger = logging.getLogger("aegis.mqtt")


def _publish_sync(topic: str, payload_json: str, host: str, port: int) -> None:
    import paho.mqtt.publish as mqtt_publish

    mqtt_publish.single(
        topic=topic,
        payload=payload_json,
        hostname=host,
        port=port,
        qos=1,
        retain=False,
        keepalive=5,
    )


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

    Non-blocking and fault-tolerant: returns False if MQTT is unconfigured or unreachable.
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

    try:
        await asyncio.wait_for(
            asyncio.to_thread(_publish_sync, topic, payload_json, host, settings.mqtt_broker_port),
            timeout=2.5,
        )
        logger.info("Published MQTT message to %s (%s)", topic, resolved_command)
        return True
    except Exception as exc:
        logger.warning("MQTT publish failed for %s (%s:%s): %s", topic, host, settings.mqtt_broker_port, exc)
        return False
