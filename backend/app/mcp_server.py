"""Official Model Context Protocol (MCP) server exposing SiteLens tools to Amber."""

from __future__ import annotations

import argparse
import sqlite3
import threading
import uuid
from typing import Any, Literal

from mcp.server.mcpserver import MCPServer
from pydantic import ValidationError

from app.engine.confidence import compute_evidence_hash
from app.models.schemas import (
    Citation,
    PrivacyAudit,
    ResolveHandoffRequest,
    SiteLensResponse,
    Telemetry,
)
from app.service import SiteLensService

mcp = MCPServer(
    "SiteLens",
    instructions=(
        "Construction contextual intelligence agent for Kaya Amber. "
        "Verifies equipment placement against POs/drawings, reconciles gate deliveries, "
        "and converts site-walk recordings into cited structured JSON."
    ),
)

_service: SiteLensService | None = None
_service_lock = threading.Lock()
_MCP_BOUNDARY_ERRORS = (
    sqlite3.Error,
    OSError,
    RuntimeError,
    FileNotFoundError,
    ValueError,
    KeyError,
    ValidationError,
)


def _get_service() -> SiteLensService:
    global _service
    with _service_lock:
        if _service is None:
            _service = SiteLensService()
        return _service


def _mcp_error_response(tool: str, project_id: str, exc: Exception) -> dict[str, Any]:
    req_id = f"sl_err_{uuid.uuid4().hex[:10]}"
    return SiteLensResponse(
        request_id=req_id,
        tool=tool,
        project_id=project_id or "UNKNOWN",
        status="ERROR",
        verdict="UNMATCHED_FLAG",
        confidence=0.0,
        needs_human_review=True,
        handoff_reason=str(exc),
        summary=f"{tool} failed safely: {exc}",
        citations=[Citation(source_type="project_registry", doc_id=tool, ref="MCP error boundary")],
        privacy_audit=PrivacyAudit(pii_redacted=True, person_tracking_disabled=True),
        telemetry=Telemetry(models_used=["deterministic-entity-linker-v1"], latency_ms=1, mode="local"),
        evidence_hash=compute_evidence_hash({"request_id": req_id, "error": str(exc)}),
    ).model_dump()


@mcp.tool()
def verify_site_equipment(
    project_id: str,
    image_path_or_b64: str,
    observed_zone_hint: str | None = None,
    qr_text: str | None = None,
) -> dict[str, Any]:
    """Verify a site equipment photo against POs, submittals, and floorplan zones."""
    try:
        resp = _get_service().verify_site_equipment(
            project_id=project_id,
            image_path_or_b64=image_path_or_b64,
            observed_zone_hint=observed_zone_hint,
            qr_text=qr_text,
        )
        return resp.model_dump()
    except _MCP_BOUNDARY_ERRORS as exc:
        return _mcp_error_response("verify_site_equipment", project_id, exc)


@mcp.tool()
def reconcile_gate_delivery(
    project_id: str,
    slip_image_path_or_b64: str,
    po_number_hint: str | None = None,
    driver_id: str = "DRIVER-ANON",
) -> dict[str, Any]:
    """Reconcile a gate delivery packing slip against open PO lines before BOL sign-off."""
    try:
        resp = _get_service().reconcile_gate_delivery(
            project_id=project_id,
            slip_image_path_or_b64=slip_image_path_or_b64,
            po_number_hint=po_number_hint,
            driver_id=driver_id,
        )
        return resp.model_dump()
    except _MCP_BOUNDARY_ERRORS as exc:
        return _mcp_error_response("reconcile_gate_delivery", project_id, exc)


@mcp.tool()
def process_site_walk_audio(
    project_id: str,
    audio_path_or_b64: str,
    speaker_role: str = "SUPT-01",
) -> dict[str, Any]:
    """Transcribe synthetic site-walk audio into cited ledger actions and ambiguity flags."""
    try:
        resp = _get_service().process_site_walk_audio(
            project_id=project_id,
            audio_path_or_b64=audio_path_or_b64,
            speaker_role=speaker_role,
        )
        return resp.model_dump()
    except _MCP_BOUNDARY_ERRORS as exc:
        return _mcp_error_response("process_site_walk_audio", project_id, exc)


@mcp.tool()
def locate_material(project_id: str, query_tag_or_serial: str) -> dict[str, Any]:
    """Locate warehouse or laydown staging position and target zone for a tag, PO, or serial."""
    try:
        resp = _get_service().locate_material(
            project_id=project_id,
            query=query_tag_or_serial,
        )
        return resp.model_dump()
    except _MCP_BOUNDARY_ERRORS as exc:
        return _mcp_error_response("locate_material", project_id, exc)


@mcp.tool()
def resolve_human_handoff(
    handoff_id: str,
    selected_entity_id: str,
    decision: Literal["APPROVE_MATCH", "REJECT_FLAG", "CONFIRM_LOCATION", "CONFIRM_ACTION"],
    idempotency_key: str,
    reviewer_role: str = "PM-01",
    notes: str | None = None,
) -> dict[str, Any]:
    """Close an open human handoff idempotently and append an audited confirmation receipt."""
    try:
        req = ResolveHandoffRequest(
            handoff_id=handoff_id,
            selected_entity_id=selected_entity_id,
            decision=decision,
            reviewer_role=reviewer_role,
            idempotency_key=idempotency_key,
            notes=notes,
        )
        resp = _get_service().resolve_human_handoff(req)
        return resp.model_dump()
    except _MCP_BOUNDARY_ERRORS as exc:
        return _mcp_error_response("resolve_human_handoff", "UNKNOWN", exc)


@mcp.tool()
def get_zone_context(project_id: str, zone_id: str) -> dict[str, Any]:
    """Return staged warehouse items, expected PO deliveries, schedule activities, and sibling zones for a zone."""
    try:
        resp = _get_service().get_zone_context(project_id=project_id, zone_id=zone_id)
        return resp.model_dump()
    except _MCP_BOUNDARY_ERRORS as exc:
        return _mcp_error_response("get_zone_context", project_id, exc)


@mcp.tool()
def list_projects() -> list[dict[str, Any]]:
    """List all indexed construction projects available in SiteLens SQLite."""
    try:
        return _get_service().store.list_projects()
    except _MCP_BOUNDARY_ERRORS as exc:
        return [{"error": f"list_projects failed safely: {exc}"}]


def main() -> None:
    parser = argparse.ArgumentParser(description="Run SiteLens MCP Server")
    parser.add_argument(
        "--transport",
        choices=["stdio", "streamable-http"],
        default="stdio",
    )
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8001)
    args = parser.parse_args()
    if args.transport == "streamable-http":
        mcp.run(transport="streamable-http", host=args.host, port=args.port)
    else:
        mcp.run(transport=args.transport)


if __name__ == "__main__":
    main()
