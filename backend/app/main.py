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
    rate_buckets: dict[str, deque[float]] = defaultdict(deque)
    rate_lock = threading.Lock()

    def _apply_security_headers(response: Response) -> Response:
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return response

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
                    return _apply_security_headers(
                        JSONResponse(
                            status_code=401,
                            content={"detail": "Invalid or missing bearer API key."},
                        )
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
                    bucket = rate_buckets[client_ip]
                    while bucket and bucket[0] < cutoff:
                        bucket.popleft()
                    if len(bucket) >= rpm:
                        return _apply_security_headers(
                            JSONResponse(
                                status_code=429,
                                content={"detail": "Rate limit exceeded; retry shortly."},
                            )
                        )
                    bucket.append(now)

        response: Response = await call_next(request)
        return _apply_security_headers(response)

    # Register CORSMiddleware AFTER http middleware so LIFO order makes CORS outermost (covers 401/429).
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(service.settings.cors_origins),
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization"],
    )

    app.state.service = service

    def _require_project(project_id: str) -> None:
        if not service.store.project_exists(project_id):
            raise HTTPException(status_code=404, detail=f"Unknown project '{project_id}'")

    def _value_error_http(exc: ValueError) -> HTTPException:
        msg = str(exc)
        status = 413 if "exceeds" in msg.lower() or "cap" in msg.lower() else 400
        return HTTPException(status_code=status, detail=msg)

    @app.get("/api/v1/health")
    def health() -> dict[str, Any]:
        try:
            with service.store._connect() as conn:
                conn.execute("SELECT 1").fetchone()
            proj_count = len(service.store.list_projects())
        except Exception as exc:
            logger.exception("Health check database failure: %s", exc)
            raise HTTPException(status_code=503, detail="Database health check failed") from exc
        return {
            "status": "ok",
            "mode": service.settings.mode,
            "projects_indexed": proj_count,
        }

    @app.get("/api/v1/projects")
    def list_projects() -> list[dict[str, Any]]:
        return service.store.list_projects()

    @app.post("/api/v1/projects/import")
    def import_project(req: ProjectImportRequest) -> dict[str, Any]:
        try:
            return service.store.import_project_bundle(req.model_dump())
        except ValueError as exc:
            msg = str(exc)
            status = 400 if "references unknown zone" in msg else 409
            raise HTTPException(status_code=status, detail=msg) from exc

    @app.get("/api/v1/project/{project_id}/overview")
    def project_overview(project_id: str) -> dict[str, Any]:
        _require_project(project_id)
        return {
            "project_id": project_id,
            "zones": service.store.get_zones(project_id),
            "po_lines": service.store.get_po_lines(project_id),
            "schedule": service.store.get_schedule_activities(project_id),
            "warehouse": service.store.get_warehouse_items(project_id),
            "open_handoffs": service.store.list_open_handoffs(project_id),
            "audit_ledger": service.store.list_audit(project_id, limit=25),
        }

    @app.get("/api/v1/floorplans/{filename}")
    def get_floorplan(filename: str) -> FileResponse:
        safe_name = Path(filename).name
        if not safe_name.lower().endswith(".svg"):
            raise HTTPException(status_code=400, detail="Only .svg floorplan assets are served.")
        target = service.settings.data_dir / "floorplans" / safe_name
        if not target.is_file():
            raise HTTPException(status_code=404, detail="Floorplan not found")
        return FileResponse(
            target,
            media_type="image/svg+xml",
            headers={
                "Content-Security-Policy": "default-src 'none'; sandbox",
                "X-Content-Type-Options": "nosniff",
                "Cache-Control": "no-cache, must-revalidate",
            },
        )

    @app.get("/api/v1/fixtures/{filename}")
    def get_fixture(filename: str) -> FileResponse:
        safe_name = Path(filename).name
        suffix = Path(safe_name).suffix.lower()
        if suffix not in {".png", ".wav"}:
            raise HTTPException(status_code=404, detail="Fixture not found")
        target = service.settings.data_dir / "fixtures" / safe_name
        if not target.is_file():
            raise HTTPException(status_code=404, detail="Fixture not found")
        media = "audio/wav" if suffix == ".wav" else "image/png"
        return FileResponse(target, media_type=media)

    @app.post("/api/v1/verify-equipment", response_model=SiteLensResponse)
    def verify_equipment_json(req: VerifyEquipmentRequest) -> SiteLensResponse:
        _require_project(req.project_id)
        try:
            return service.verify_site_equipment(
                project_id=req.project_id,
                image_path_or_b64=req.image_path_or_b64,
                observed_zone_hint=req.observed_zone_hint,
                qr_text=req.qr_text,
            )
        except FileNotFoundError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except ValueError as exc:
            raise _value_error_http(exc) from exc

    @app.post("/api/v1/verify-equipment/upload", response_model=SiteLensResponse)
    async def verify_equipment_upload(
        file: Annotated[UploadFile, File()],
        project_id: Annotated[str, Form(min_length=1, max_length=64)] = "PROJ-HORIZON-DC1",
        observed_zone_hint: Annotated[str | None, Form(max_length=160)] = None,
        qr_text: Annotated[str | None, Form(max_length=160)] = None,
    ) -> SiteLensResponse:
        await run_in_threadpool(_require_project, project_id)
        raw = await _read_bounded_upload(file, MAX_IMAGE_BYTES, "Image")
        b64 = f"data:image/png;base64,{base64.b64encode(raw).decode('ascii')}"
        try:
            return await run_in_threadpool(
                service.verify_site_equipment,
                project_id=project_id,
                image_path_or_b64=b64,
                observed_zone_hint=observed_zone_hint,
                qr_text=qr_text,
            )
        except ValueError as exc:
            raise _value_error_http(exc) from exc

    @app.post("/api/v1/reconcile-delivery", response_model=SiteLensResponse)
    def reconcile_delivery_json(req: ReconcileDeliveryRequest) -> SiteLensResponse:
        _require_project(req.project_id)
        try:
            return service.reconcile_gate_delivery(
                project_id=req.project_id,
                slip_image_path_or_b64=req.slip_image_path_or_b64,
                po_number_hint=req.po_number_hint,
                driver_id=req.driver_id,
            )
        except FileNotFoundError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except ValueError as exc:
            raise _value_error_http(exc) from exc

    @app.post("/api/v1/reconcile-delivery/upload", response_model=SiteLensResponse)
    async def reconcile_delivery_upload(
        file: Annotated[UploadFile, File()],
        project_id: Annotated[str, Form(min_length=1, max_length=64)] = "PROJ-HORIZON-DC1",
        po_number_hint: Annotated[str | None, Form(max_length=160)] = None,
        driver_id: Annotated[str, Form(max_length=120)] = "DRIVER-ANON",
    ) -> SiteLensResponse:
        await run_in_threadpool(_require_project, project_id)
        raw = await _read_bounded_upload(file, MAX_IMAGE_BYTES, "Image")
        b64 = f"data:image/png;base64,{base64.b64encode(raw).decode('ascii')}"
        try:
            return await run_in_threadpool(
                service.reconcile_gate_delivery,
                project_id=project_id,
                slip_image_path_or_b64=b64,
                po_number_hint=po_number_hint,
                driver_id=driver_id,
            )
        except ValueError as exc:
            raise _value_error_http(exc) from exc

    @app.post("/api/v1/process-site-walk", response_model=SiteLensResponse)
    def process_site_walk_json(req: SiteWalkAudioRequest) -> SiteLensResponse:
        _require_project(req.project_id)
        try:
            return service.process_site_walk_audio(
                project_id=req.project_id,
                audio_path_or_b64=req.audio_path_or_b64,
                speaker_role=req.speaker_role,
            )
        except FileNotFoundError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except ValueError as exc:
            raise _value_error_http(exc) from exc

    @app.post("/api/v1/process-site-walk/upload", response_model=SiteLensResponse)
    async def process_site_walk_upload(
        file: Annotated[UploadFile, File()],
        project_id: Annotated[str, Form(min_length=1, max_length=64)] = "PROJ-HORIZON-DC1",
        speaker_role: Annotated[str, Form(max_length=120)] = "SUPT-01",
    ) -> SiteLensResponse:
        await run_in_threadpool(_require_project, project_id)
        raw = await _read_bounded_upload(file, MAX_AUDIO_BYTES, "Audio")
        if len(raw) < 12 or raw[:4] != b"RIFF" or raw[8:12] != b"WAVE":
            raise HTTPException(
                status_code=400,
                detail="Unsupported audio file; upload a valid RIFF/WAVE (.wav) recording.",
            )
        b64 = f"data:audio/wav;base64,{base64.b64encode(raw).decode('ascii')}"
        try:
            return await run_in_threadpool(
                service.process_site_walk_audio,
                project_id=project_id,
                audio_path_or_b64=b64,
                speaker_role=speaker_role,
            )
        except ValueError as exc:
            raise _value_error_http(exc) from exc

    @app.get("/api/v1/locate-material", response_model=SiteLensResponse)
    def locate_material_endpoint(
        query: Annotated[str, Query(min_length=1, max_length=160)],
        project_id: Annotated[str, Query(min_length=1, max_length=64)] = "PROJ-HORIZON-DC1",
    ) -> SiteLensResponse:
        _require_project(project_id)
        return service.locate_material(project_id=project_id, query=query)

    @app.post("/api/v1/resolve-handoff", response_model=SiteLensResponse)
    def resolve_handoff_endpoint(req: ResolveHandoffRequest) -> SiteLensResponse:
        try:
            return service.resolve_human_handoff(req)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc

    @app.post("/api/v1/demo/{scenario_id}", response_model=SiteLensResponse)
    def run_demo(scenario_id: str) -> SiteLensResponse:
        try:
            return service.run_demo_scenario(scenario_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

    return app


app = create_app()
