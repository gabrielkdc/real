from __future__ import annotations

import secrets
from pathlib import Path

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse

from app.config import settings
from app.database import db_session, utc_now_iso
from app.schemas import AudioChunkMetadata
from app.services.hooks import event_hooks

router = APIRouter(prefix="/emergencies", tags=["audio"])

ALLOWED_EXTENSIONS: dict[str, str] = {
    ".m4a": "audio/mp4",
    ".mp4": "audio/mp4",
    ".aac": "audio/aac",
    ".wav": "audio/wav",
    ".webm": "audio/webm",
    ".ogg": "audio/ogg",
    ".mp3": "audio/mpeg",
}


def _safe_extension(filename: str | None, content_type: str | None) -> str:
    if filename:
        ext = Path(filename).suffix.lower()
        if ext in ALLOWED_EXTENSIONS:
            return ext
    if content_type:
        ct = content_type.lower().split(";")[0].strip()
        for ext, mime in ALLOWED_EXTENSIONS.items():
            if mime == ct:
                return ext
    return ".m4a"


@router.post(
    "/{emergency_id}/audio-chunks",
    response_model=AudioChunkMetadata,
    status_code=status.HTTP_201_CREATED,
)
async def upload_audio_chunk(
    emergency_id: str,
    file: UploadFile = File(...),
    seq: int = Form(..., ge=1),
    duration_ms: int = Form(2500, ge=100, le=60000),
) -> AudioChunkMetadata:
    with db_session() as conn:
        row = conn.execute(
            "SELECT id, user_id, ephemeral_token, iot_zone_id FROM emergencies WHERE id = ?",
            (emergency_id,),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Emergency not found")

    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Empty audio chunk")
    if len(raw) > settings.audio_max_chunk_bytes:
        raise HTTPException(status_code=413, detail="Audio chunk exceeds maximum allowed size")

    ext = _safe_extension(file.filename, file.content_type)
    target_dir = Path(settings.audio_chunks_dir) / emergency_id
    target_dir.mkdir(parents=True, exist_ok=True)
    target_path = target_dir / f"chunk_{seq:04d}{ext}"
    target_path.write_bytes(raw)

    now = utc_now_iso()
    with db_session() as conn:
        conn.execute(
            """
            INSERT INTO audio_chunks (emergency_id, seq, file_path, duration_ms, created_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(emergency_id, seq) DO UPDATE SET
                file_path = excluded.file_path,
                duration_ms = excluded.duration_ms,
                created_at = excluded.created_at
            """,
            (emergency_id, seq, str(target_path), duration_ms, now),
        )

    token = row["ephemeral_token"]
    chunk_url = f"/api/v1/emergencies/{emergency_id}/audio-chunks/{seq}?token={token}"

    await event_hooks.on_audio_chunk_uploaded(
        {
            "emergency_id": emergency_id,
            "user_id": row["user_id"],
            "iot_zone": row["iot_zone_id"],
            "ephemeral_token": token,
            "seq": seq,
            "url": chunk_url,
            "duration_ms": duration_ms,
            "created_at": now,
        }
    )

    return AudioChunkMetadata(
        seq=seq,
        url=chunk_url,
        duration_ms=duration_ms,
        created_at=now,
    )


@router.get("/{emergency_id}/audio-chunks/{seq}")
def get_audio_chunk(
    emergency_id: str,
    seq: int,
    token: str | None = Query(default=None),
) -> FileResponse:
    with db_session() as conn:
        emg = conn.execute(
            "SELECT ephemeral_token FROM emergencies WHERE id = ?",
            (emergency_id,),
        ).fetchone()
        if not emg:
            raise HTTPException(status_code=404, detail="Emergency not found")

        expected = emg["ephemeral_token"]
        if not token or not secrets.compare_digest(token, expected):
            raise HTTPException(status_code=403, detail="Invalid or missing ephemeral token")

        chunk = conn.execute(
            "SELECT file_path FROM audio_chunks WHERE emergency_id = ? AND seq = ?",
            (emergency_id, seq),
        ).fetchone()
        if not chunk:
            raise HTTPException(status_code=404, detail="Audio chunk not found")

    file_path = Path(chunk["file_path"])
    if not file_path.is_file():
        raise HTTPException(status_code=404, detail="Audio chunk file expired or missing")

    media_type = ALLOWED_EXTENSIONS.get(file_path.suffix.lower(), "application/octet-stream")
    return FileResponse(
        path=str(file_path),
        media_type=media_type,
        headers={"Cache-Control": "private, max-age=300"},
    )
