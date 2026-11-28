from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field

UserRole = Literal["PROTECTED", "GUARDIAN"]
EmergencyStatus = Literal["ACTIVE", "ACKNOWLEDGED", "RESOLVED"]
TriggerType = Literal[
    "TACTILE_3_TAP",
    "VOICE_KEYWORD",
    "KINEMATIC_FALL",
    "KINEMATIC_STRUGGLE",
    "MULTIMODAL",
    "COERCION_SEQUENCE",
    "MANUAL_TEST",
]


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: str
    db: Literal["connected"]


class UserRegisterRequest(BaseModel):
    id: str | None = None
    alias: str = Field(..., min_length=1, max_length=120)
    role: UserRole = "PROTECTED"
    neighborhood_zone_id: str | None = None
    vault_secret_hash: str | None = None
    duress_secret_hash: str | None = None


class UserResponse(BaseModel):
    id: str
    alias: str
    role: UserRole
    neighborhood_zone_id: str
    created_at: str


class ContactCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    phone: str | None = None
    telegram_chat_id: str | None = None
    guardian_user_id: str | None = None


class ContactResponse(BaseModel):
    id: str
    owner_user_id: str
    name: str
    phone: str | None = None
    telegram_chat_id: str | None = None
    guardian_user_id: str | None = None
    is_active: bool
    created_at: str


class LocationPayload(BaseModel):
    lat: float = Field(..., ge=-90.0, le=90.0)
    lng: float = Field(..., ge=-180.0, le=180.0)
    accuracy_m: float | None = Field(default=None, ge=0.0)


class DeviceStatePayload(BaseModel):
    battery_pct: int | None = Field(default=None, ge=0, le=100)
    pocket_mode: bool | None = None


class PayloadConfig(BaseModel):
    send_gps: bool = True
    send_audio: bool = True
    send_text: bool = True
    audio_window_seconds: int = Field(default=30, ge=5, le=3600)


class SensorSummary(BaseModel):
    model_config = ConfigDict(extra="allow")

    sensitivity: Literal["Baja", "Media", "Alta"] | str | None = "Media"
    matched_keyword: str | None = None
    tactile_intervals_ms: list[int] | None = None
    accel_rms: float | None = None
    audio_peak_db: float | None = None


class TriggerEmergencyRequest(BaseModel):
    user_id: str = Field(..., min_length=1)
    victim_alias: str | None = None
    neighborhood_zone_id: str | None = None
    trigger_type: TriggerType
    confidence: float = Field(default=0.95, ge=0.0, le=1.0)
    timestamp_utc: str | None = None
    coercion_detected: bool = False
    location: LocationPayload | None = None
    device_state: DeviceStatePayload | None = None
    payload_config: PayloadConfig = Field(default_factory=PayloadConfig)
    sensor_summary: SensorSummary = Field(default_factory=SensorSummary)


class TriggerEmergencyResponse(BaseModel):
    emergency_id: str
    user_id: str
    status: EmergencyStatus
    trigger_type: TriggerType
    coercion_detected: bool
    ephemeral_token: str
    iot_zone: str
    live_url: str
    created_at: str


class TelemetryCreateRequest(BaseModel):
    lat: float = Field(..., ge=-90.0, le=90.0)
    lng: float = Field(..., ge=-180.0, le=180.0)
    accuracy_m: float | None = Field(default=None, ge=0.0)
    battery_pct: int | None = Field(default=None, ge=0, le=100)
    recorded_at: str | None = None


class TelemetryPointResponse(BaseModel):
    id: int
    emergency_id: str
    lat: float
    lng: float
    accuracy_m: float | None = None
    battery_pct: int | None = None
    recorded_at: str


class AudioChunkMetadata(BaseModel):
    seq: int
    url: str
    duration_ms: int
    created_at: str


class IoTZoneState(BaseModel):
    zone_id: str
    exterior_lights_on: bool
    community_siren_on: bool
    updated_at: str


class IoTCommandRequest(BaseModel):
    command: Literal["ACTIVATE", "DEACTIVATE", "SET"] = "ACTIVATE"
    exterior_lights_on: bool | None = None
    community_siren_on: bool | None = None
    emergency_id: str | None = None


class TelegramInviteRequest(BaseModel):
    user_id: str = Field(..., min_length=1)
    victim_alias: str | None = None
    contact_name: str | None = Field(default=None, max_length=120)
    expires_in_hours: int = Field(default=24, ge=1, le=168)
    max_uses: int = Field(default=10, ge=1, le=100)


class TelegramInviteResponse(BaseModel):
    code: str
    user_id: str
    bot_username: str
    deep_link: str
    max_uses: int
    use_count: int = 0
    created_at: str
    expires_at: str


class TelegramWebhookSetupResponse(BaseModel):
    ok: bool
    webhook_url: str
    bot_username: str | None = None
    description: str | None = None


class AcknowledgeRequest(BaseModel):
    acknowledged_by: str | None = None


class ResolveRequest(BaseModel):
    is_duress: bool = False
    resolved_by: str | None = None
    turn_off_iot: bool = True


class ResolveResponse(BaseModel):
    ok: bool = True
    emergency_id: str
    status: Literal["RESOLVED"] = "RESOLVED"
    message: str = "Emergency resolved"


class EmergencyDetailResponse(BaseModel):
    emergency_id: str
    user_id: str
    victim_alias: str
    trigger_type: TriggerType
    status: EmergencyStatus
    coercion_detected: bool
    confidence: float
    ephemeral_token: str
    iot_zone: str
    iot_state: IoTZoneState | None = None
    sensor_summary: dict[str, Any] = Field(default_factory=dict)
    payload_config: dict[str, Any] = Field(default_factory=dict)
    latest_location: TelemetryPointResponse | None = None
    telemetry: list[TelemetryPointResponse] = Field(default_factory=list)
    audio_chunks: list[AudioChunkMetadata] = Field(default_factory=list)
    created_at: str
    acknowledged_at: str | None = None
    acknowledged_by: str | None = None
    resolved_at: str | None = None
