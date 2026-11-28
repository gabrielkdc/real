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
    cors_origins: list[str] = field(
        default_factory=lambda: _parse_cors_origins(os.getenv("CORS_ORIGINS", "*"))
    )
    default_zone_id: str = field(
        default_factory=lambda: os.getenv("DEFAULT_ZONE_ID", "cuadra_chihuahua_01")
    )

    def ensure_dirs(self) -> None:
        Path(self.database_path).parent.mkdir(parents=True, exist_ok=True)
        Path(self.audio_chunks_dir).mkdir(parents=True, exist_ok=True)


settings = Settings()
