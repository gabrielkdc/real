from __future__ import annotations

import logging
from contextlib import asynccontextmanager
import logging
from typing import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import audio, emergencies, health, iot, telegram, users, ws
from app.config import settings
from app.database import init_db
from app.services.background import drain

# Prevent httpx/httpcore INFO logs from printing Telegram Bot API URLs containing the bot token.
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    init_db()
    # httpx logs full request URLs at INFO, which include the Telegram bot token.
    for name in ("httpx", "httpcore"):
        logging.getLogger(name).setLevel(logging.WARNING)
    yield
    await drain(8.0)


def create_app() -> FastAPI:
    app = FastAPI(
        title="ChromaTap / Project Aegis Backend",
        version="1.0.0",
        description="Silent emergency detector orchestrator (REST + WebSockets + IoT)",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health.router, prefix="/api/v1")
    app.include_router(users.router, prefix="/api/v1")
    app.include_router(emergencies.router, prefix="/api/v1")
    app.include_router(audio.router, prefix="/api/v1")
    app.include_router(iot.router, prefix="/api/v1")
    app.include_router(telegram.router, prefix="/api/v1")
    app.include_router(ws.router)

    return app


app = create_app()
