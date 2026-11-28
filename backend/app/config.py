import os
from dataclasses import dataclass, field
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()


def _parse_cors_origins(raw: str) -> list[str]:
    if not raw or raw.strip() == "*":
        return ["*"]
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


@dataclass
class Settings:
    public_base_url: str = field(
        default_factory=lambda: os.getenv("PUBLIC_BASE_URL", "http://localhost:8000").rstrip("/")
    )
    database_path: str = field(
        default_factory=lambda: os.getenv("DATABASE_PATH", "./data/aegis.db")
    )
    audio_chunks_dir: str = field(
        default_factory=lambda: os.getenv("AUDIO_CHUNKS_DIR", "./tmp_audio")
    )
    audio_max_chunk_bytes: int = field(
        default_factory=lambda: int(os.getenv("AUDIO_MAX_CHUNK_BYTES", str(5 * 1024 * 1024)))
    )
    audio_max_emergency_bytes: int = field(
        default_factory=lambda: int(os.getenv("AUDIO_MAX_EMERGENCY_BYTES", str(100 * 1024 * 1024)))
    )
    audio_min_free_bytes: int = field(
        default_factory=lambda: int(os.getenv("AUDIO_MIN_FREE_BYTES", str(500 * 1024 * 1024)))
    )
    cors_origins: list[str] = field(
        default_factory=lambda: _parse_cors_origins(os.getenv("CORS_ORIGINS", "*"))
    )
    default_zone_id: str = field(
        default_factory=lambda: os.getenv("DEFAULT_ZONE_ID", "cuadra_chihuahua_01")
    )

    # External alert channels
    telegram_bot_token: str = field(default_factory=lambda: os.getenv("TELEGRAM_BOT_TOKEN", "").strip())
    telegram_bot_username: str = field(
        default_factory=lambda: os.getenv("TELEGRAM_BOT_USERNAME", "").strip().lstrip("@")
    )
    telegram_default_chat_id: str = field(
        default_factory=lambda: os.getenv("TELEGRAM_DEFAULT_CHAT_ID", "").strip()
    )
    telegram_webhook_secret: str = field(
        default_factory=lambda: os.getenv("TELEGRAM_WEBHOOK_SECRET", "").strip()
    )
    twilio_account_sid: str = field(default_factory=lambda: os.getenv("TWILIO_ACCOUNT_SID", "").strip())
    twilio_auth_token: str = field(default_factory=lambda: os.getenv("TWILIO_AUTH_TOKEN", "").strip())
    twilio_from_number: str = field(default_factory=lambda: os.getenv("TWILIO_FROM_NUMBER", "").strip())

    # IoT MQTT
    mqtt_broker_host: str = field(default_factory=lambda: os.getenv("MQTT_BROKER_HOST", "").strip())
    mqtt_broker_port: int = field(default_factory=lambda: int(os.getenv("MQTT_BROKER_PORT", "1883")))

    def ensure_dirs(self) -> None:
        Path(self.database_path).parent.mkdir(parents=True, exist_ok=True)
        Path(self.audio_chunks_dir).mkdir(parents=True, exist_ok=True)


settings = Settings()
