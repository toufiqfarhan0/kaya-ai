"""Deterministic gate delivery packing-slip vs. PO line reconciler."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Any

from app.config import estimate_cost_usd
from app.db.store import SiteLensStore
from app.engine.confidence import (
    clamp_confidence,
    compute_evidence_hash,
    should_escalate_to_human,
)
from app.models.schemas import (
    Citation,
    Discrepancy,
    PrivacyAudit,
    RecommendedAction,
    SiteLensResponse,
    Telemetry,
)
from app.privacy.sanitizer import sanitize_actor_id, scrub_pii_text


@dataclass(frozen=True)
class DeliveredSlipLine:
    """Extracted line item from a delivery packing slip."""

    sku: str | None
    asset_tag: str | None
    delivered_qty: int
    unit: str | None = None
    ocr_bbox_ref: str = "Slip row"


@dataclass(frozen=True)
class DeliveryObservation:
    """Normalized observation extracted from a gate packing slip + optional pallet photo."""

    source_label: str
    po_id: str | None
    driver_id: str
    lines: list[DeliveredSlipLine]
    ocr_quality: float
    ocr_bboxes: list[str]
    models_used: list[str]
    input_tokens: int
    output_tokens: int
    faces_blurred: int
    plates_blurred: int
    mode: str


def reconcile_line_quantities(
    ordered_qty: int,
    previously_received_qty: int,
    delivered_qty: int,
) -> tuple[int, int, str]:
    """Pure deterministic line reconciliation.

    Returns (remaining_open_qty, variance, line_status).
    Invariant: variance == delivered_qty - max(0, ordered_qty - previously_received_qty).
    """
    if ordered_qty < 0 or previously_received_qty < 0 or delivered_qty < 0:
        raise ValueError("Quantities must be non-negative")
    remaining_open = max(0, ordered_qty - previously_received_qty)
    variance = delivered_qty - remaining_open
    if variance < 0:
        return remaining_open, variance, "SHORT"
    if variance > 0:
        return remaining_open, variance, "OVER"
    return remaining_open, variance, "COMPLETE"


def reconcile_delivery(
    store: SiteLensStore,
    *,
    project_id: str,
    observation: DeliveryObservation,
    latency_ms: int,
) -> SiteLensResponse:
    """Reconcile a gate delivery packing slip against open PO lines before BOL sign-off."""
    request_id = f"sl_{uuid.uuid4().hex[:12]}"
    clean_driver = sanitize_actor_id(observation.driver_id, default_role="DRIVER-ANON")
    raw_ocr = observation.ocr_bboxes[:5] or ["No legible slip rows extracted"]
    scrubbed_ocr = [scrub_pii_text(r, default_role="DRIVER-ANON") for r in raw_ocr]
    ocr_redacted = any(res.pii_redacted for res in scrubbed_ocr)
    privacy = PrivacyAudit(
        faces_blurred=observation.faces_blurred,
        plates_blurred=observation.plates_blurred,
        pii_redacted=(
            clean_driver.pii_redacted or ocr_redacted or observation.faces_blurred > 0 or observation.plates_blurred > 0
        ),
        person_tracking_disabled=True,
        synthetic_actor_id=clean_driver.clean_text,
    )
    models = list(dict.fromkeys([*observation.models_used, "deterministic-entity-linker-v1"]))
    telemetry = Telemetry(
        models_used=models,
        input_tokens=observation.input_tokens,
        output_tokens=observation.output_tokens,
        estimated_cost_usd=estimate_cost_usd(models, observation.input_tokens, observation.output_tokens),
        latency_ms=latency_ms,
        mode="hybrid" if observation.mode == "hybrid" else "local",
    )
    ocr_cites = [
        Citation(source_type="image_ocr", doc_id=observation.source_label, ref=res.clean_text) for res in scrubbed_ocr
    ]

    if not store.project_exists(project_id):
        return SiteLensResponse(
            request_id=request_id,
            tool="reconcile_gate_delivery",
            project_id=project_id,
            status="NO_MATCH",
            verdict="UNMATCHED_FLAG",
            confidence=0.0,
            needs_human_review=True,
            handoff_reason=f"Project '{project_id}' does not exist in SQLite.",
            summary=f"Unknown project '{project_id}'; cannot reconcile delivery.",
            citations=ocr_cites,
            privacy_audit=privacy,
            telemetry=telemetry,
            evidence_hash=compute_evidence_hash({"request_id": request_id, "project_id": project_id}),
        )

    zones = store.get_zones(project_id)
    receiving_zone = next(
        (str(z["zone_id"]) for z in zones if "GATE" in str(z["zone_id"]).upper() or "RECEIV" in str(z["name"]).upper()),
        "RECEIVING-GATE",
    )

    if not observation.po_id:
        handoff_id = f"ho_{uuid.uuid4().hex[:10]}"
        store.create_handoff(
            handoff_id=handoff_id,
            project_id=project_id,
            tool="reconcile_gate_delivery",
            reason="Missing or unreadable PO number on packing slip.",
            candidates=[],
        )
        resp = SiteLensResponse(
            request_id=request_id,
