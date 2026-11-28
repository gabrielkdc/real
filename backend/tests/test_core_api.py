from __future__ import annotations

from pathlib import Path
import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.database import init_db
from app.main import create_app


@pytest.fixture()
def client(tmp_path: Path):
    db_file = tmp_path / "test_aegis.db"
    audio_dir = tmp_path / "audio"
    settings.database_path = str(db_file)
    settings.audio_chunks_dir = str(audio_dir)
    init_db(str(db_file))
    app = create_app()
    with TestClient(app) as test_client:
        yield test_client


def test_health_endpoint(client: TestClient) -> None:
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "service": "aegis-backend", "db": "connected"}


def test_register_user_and_contacts_crud(client: TestClient) -> None:
    reg = client.post(
        "/api/v1/users/register",
        json={
            "id": "usr_maria",
            "alias": "María G.",
            "role": "PROTECTED",
            "neighborhood_zone_id": "cuadra_chihuahua_01",
        },
    )
    assert reg.status_code == 201
    assert reg.json()["id"] == "usr_maria"
    assert reg.json()["neighborhood_zone_id"] == "cuadra_chihuahua_01"

    added = client.post(
        "/api/v1/users/usr_maria/contacts",
        json={
            "name": "Carlos (Hermano)",
            "phone": "+526141234567",
            "telegram_chat_id": "99887766",
        },
    )
    assert added.status_code == 201
    contact_id = added.json()["id"]

    listed = client.get("/api/v1/users/usr_maria/contacts")
    assert listed.status_code == 200
    assert len(listed.json()) == 1
    assert listed.json()[0]["name"] == "Carlos (Hermano)"

    deleted = client.delete(f"/api/v1/users/usr_maria/contacts/{contact_id}")
    assert deleted.status_code == 204

    listed_after = client.get("/api/v1/users/usr_maria/contacts")
    assert listed_after.status_code == 200
    assert listed_after.json() == []


def test_emergency_lifecycle_and_coercion_protocol(client: TestClient) -> None:
    # 1. Trigger emergency (auto-creates user stub if not registered yet)
    trig = client.post(
        "/api/v1/emergencies/trigger",
        json={
            "user_id": "usr_demo_01",
            "victim_alias": "María G.",
            "trigger_type": "TACTILE_3_TAP",
            "confidence": 0.95,
            "location": {"lat": 28.6353, "lng": -106.0889, "accuracy_m": 10.0},
            "device_state": {"battery_pct": 78, "pocket_mode": True},
            "sensor_summary": {
                "sensitivity": "Media",
                "tactile_intervals_ms": [340, 365],
                "accel_rms": 6.8,
            },
        },
    )
    assert trig.status_code == 201
    trig_data = trig.json()
    emergency_id = trig_data["emergency_id"]
    token = trig_data["ephemeral_token"]
    assert trig_data["status"] == "ACTIVE"
    assert trig_data["coercion_detected"] is False
    assert token.startswith("tok_")

    # 2. Verify active emergencies list & IoT auto-activation
    active = client.get("/api/v1/emergencies/active")
    assert active.status_code == 200
    assert len(active.json()) == 1
    active_item = active.json()[0]
    assert active_item["emergency_id"] == emergency_id
    assert active_item["iot_state"]["exterior_lights_on"] is True
    assert active_item["iot_state"]["community_siren_on"] is True
    assert active_item["latest_location"]["lat"] == pytest.approx(28.6353)

    # 3. Append GPS telemetry point
    tel = client.post(
        f"/api/v1/emergencies/{emergency_id}/telemetry",
        json={"lat": 28.6359, "lng": -106.0895, "accuracy_m": 8.0, "battery_pct": 76},
    )
    assert tel.status_code == 201

    # 4. Lookup via ephemeral live token (for Telegram /live/[token] page)
    live = client.get(f"/api/v1/emergencies/live/{token}")
    assert live.status_code == 200
    assert len(live.json()["telemetry"]) == 2
    assert live.json()["latest_location"]["battery_pct"] == 76

    # 5. Coercion resolve (is_duress=True): returns plausible 200 OK but keeps ACTIVE & flags coercion
    duress_res = client.post(
        f"/api/v1/emergencies/{emergency_id}/resolve",
        json={"is_duress": True},
    )
    assert duress_res.status_code == 200
    assert duress_res.json()["status"] == "RESOLVED"

    detail_after_duress = client.get(f"/api/v1/emergencies/{emergency_id}")
    assert detail_after_duress.status_code == 200
    assert detail_after_duress.json()["status"] == "ACTIVE"
    assert detail_after_duress.json()["coercion_detected"] is True
    assert detail_after_duress.json()["resolved_at"] is None

    # 6. Guardian acknowledges
    ack = client.post(
        f"/api/v1/emergencies/{emergency_id}/acknowledge",
        json={"acknowledged_by": "Vecino Juan"},
    )
    assert ack.status_code == 200
    assert ack.json()["status"] == "ACKNOWLEDGED"
    assert ack.json()["acknowledged_by"] == "Vecino Juan"

    # 7. Real resolve (is_duress=False): closes emergency and turns off IoT zone
    real_res = client.post(
        f"/api/v1/emergencies/{emergency_id}/resolve",
        json={"is_duress": False, "resolved_by": "María G."},
    )
    assert real_res.status_code == 200

    detail_final = client.get(f"/api/v1/emergencies/{emergency_id}")
    assert detail_final.status_code == 200
    assert detail_final.json()["status"] == "RESOLVED"
    assert detail_final.json()["resolved_at"] is not None
    assert detail_final.json()["iot_state"]["exterior_lights_on"] is False
    assert detail_final.json()["iot_state"]["community_siren_on"] is False

    # 8. Active list is now empty
    assert client.get("/api/v1/emergencies/active").json() == []


def test_coercion_sequence_trigger_sets_flag_immediately(client: TestClient) -> None:
    trig = client.post(
        "/api/v1/emergencies/trigger",
        json={
            "user_id": "usr_duress",
            "trigger_type": "COERCION_SEQUENCE",
            "confidence": 1.0,
        },
    )
    assert trig.status_code == 201
    assert trig.json()["coercion_detected"] is True
