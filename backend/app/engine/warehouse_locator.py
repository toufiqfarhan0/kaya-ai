"""Warehouse locator and idempotent human handoff resolution workflows."""

from __future__ import annotations

import uuid

from app.config import estimate_cost_usd
from app.db.store import SiteLensStore
from app.engine.confidence import compute_evidence_hash
from app.models.schemas import (
    CandidateOption,
    Citation,
    PrivacyAudit,
    RecommendedAction,
    ResolveHandoffRequest,
    SiteLensResponse,
    Telemetry,
)
from app.privacy.sanitizer import sanitize_actor_id, scrub_pii_text


def locate_warehouse_material(
    store: SiteLensStore,
    *,
    project_id: str,
    query: str,
    latency_ms: int = 4,
) -> SiteLensResponse:
    """Find warehouse/laydown staging rack, target zone, and schedule link for a query."""
    request_id = f"sl_{uuid.uuid4().hex[:12]}"
    models = ["deterministic-entity-linker-v1"]
    telemetry = Telemetry(
        models_used=models,
        input_tokens=0,
        output_tokens=0,
        estimated_cost_usd=estimate_cost_usd(models, 0, 0),
        latency_ms=latency_ms,
        mode="local",
    )
    clean_q_res = scrub_pii_text(query, default_role="USER-ANON")
    safe_query = clean_q_res.clean_text
    privacy = PrivacyAudit(
        pii_redacted=clean_q_res.pii_redacted,
        person_tracking_disabled=True,
    )

    q = query.strip().upper()
    if not store.project_exists(project_id) or not q:
        return SiteLensResponse(
            request_id=request_id,
            tool="locate_material",
            project_id=project_id,
            status="NO_MATCH",
            verdict="UNMATCHED_FLAG",
            confidence=0.0,
            needs_human_review=True,
            handoff_reason="Unknown project or empty material query.",
            summary="No warehouse material record matched empty or invalid query.",
            citations=[
                Citation(
                    source_type="warehouse",
                    doc_id="warehouse_inventory",
                    ref=f"Query '{safe_query}' returned 0 rows",
                )
            ],
            privacy_audit=privacy,
            telemetry=telemetry,
            evidence_hash=compute_evidence_hash({"request_id": request_id, "query": safe_query}),
        )

    items = store.get_warehouse_items(project_id)
    po_lines = store.get_po_lines(project_id)
    po_by_tag = {str(r["asset_tag"]).upper(): r for r in po_lines}

    matches = [
        item
        for item in items
        if q in str(item["asset_tag"]).upper()
        or q in str(item["po_id"]).upper()
        or q in str(item["rack_or_bay"]).upper()
        or (
            str(item["asset_tag"]).upper() in po_by_tag
            and q in str(po_by_tag[str(item["asset_tag"]).upper()]["serial"]).upper()
        )
    ]

    if not matches:
        resp = SiteLensResponse(
            request_id=request_id,
            tool="locate_material",
            project_id=project_id,
            status="NO_MATCH",
            verdict="UNMATCHED_FLAG",
            confidence=0.1,
            needs_human_review=True,
            handoff_reason=f"No staged inventory matching '{safe_query}'.",
            summary=f"Material '{safe_query}' not found in warehouse/laydown inventory.",
            citations=[
                Citation(
                    source_type="warehouse",
                    doc_id="warehouse_inventory",
                    ref=f"Scanned {len(items)} staged records for '{safe_query}'",
                )
            ],
            privacy_audit=privacy,
            telemetry=telemetry,
            evidence_hash=compute_evidence_hash({"request_id": request_id, "query": safe_query}),
        )
        store.append_audit(
            request_id,
            project_id,
            "locate_material",
