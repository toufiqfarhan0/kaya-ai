"""FastAPI HTTP gateway for SiteLens Field App & Superintendent Cockpit."""

from __future__ import annotations

import base64
import hmac
import logging
import threading
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Annotated, Any

from fastapi import FastAPI, File, Form, HTTPException, Query, Request, Response, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from app.config import MAX_AUDIO_BYTES, MAX_IMAGE_BYTES, Settings
from app.models.schemas import (
    ProjectImportRequest,
    ReconcileDeliveryRequest,
    ResolveHandoffRequest,
    SiteLensResponse,
    SiteWalkAudioRequest,
    VerifyEquipmentRequest,
)
from app.service import SiteLensService

logger = logging.getLogger("sitelens.api")


async def _read_bounded_upload(file: UploadFile, max_bytes: int, label: str) -> bytes:
    """Stream upload in 64KB chunks, failing fast on empty files or >max_bytes payloads."""
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await file.read(65_536)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(status_code=413, detail=f"{label} exceeds {max_bytes // (1024 * 1024)}MB cap")
        chunks.append(chunk)
    raw = b"".join(chunks)
    if not raw:
        raise HTTPException(status_code=400, detail=f"Uploaded {label.lower()} file is empty.")
    return raw


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build configured FastAPI application."""
    service = SiteLensService(settings=settings)
    app = FastAPI(
        title="SiteLens API",
        version="0.1.0",
        description="Kaya AI Track 02 Contextual Intelligence REST + MCP backend.",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(service.settings.cors_origins),
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization"],
    )

    rate_buckets: dict[str, deque[float]] = defaultdict(deque)
    rate_lock = threading.Lock()

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next: Any) -> Response:
        if request.url.path.startswith("/api/v1/") and request.method != "OPTIONS":
            is_health = request.url.path == "/api/v1/health"
            is_public_asset = request.url.path.startswith(("/api/v1/floorplans/", "/api/v1/fixtures/"))
            expected_key = service.settings.api_key
            if expected_key and not is_health and not is_public_asset:
                auth = request.headers.get("authorization", "")
                token = auth[7:].strip() if auth.lower().startswith("bearer ") else ""
                if not hmac.compare_digest(token, expected_key):
                    return JSONResponse(
                        status_code=401,
                        content={"detail": "Invalid or missing bearer API key."},
                    )
            rpm = service.settings.rate_limit_rpm
            if rpm > 0 and not is_health:
                client_ip = request.client.host if request.client else "unknown"
                now = time.monotonic()
                cutoff = now - 60.0
                with rate_lock:
                    stale_ips = [ip for ip, b in rate_buckets.items() if not b or b[-1] < cutoff]
                    for ip in stale_ips:
                        rate_buckets.pop(ip, None)
