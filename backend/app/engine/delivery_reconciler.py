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
from app.engine.zone_context import build_zone_context
from app.models.schemas import (
    CandidateOption,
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
    pii_redacted: bool = False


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
            clean_driver.pii_redacted
            or ocr_redacted
            or observation.pii_redacted
            or observation.faces_blurred > 0
            or observation.plates_blurred > 0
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
            tool="reconcile_gate_delivery",
            project_id=project_id,
            status="NEEDS_HUMAN_REVIEW",
            verdict="AMBIGUOUS_HANDOFF",
            confidence=clamp_confidence(0.35 * observation.ocr_quality),
            needs_human_review=True,
            handoff_id=handoff_id,
            handoff_reason="Could not identify PO number on packing slip.",
            summary="Packing slip PO number missing or illegible; hold gate release for clerk.",
            citations=ocr_cites,
            recommended_actions=[
                RecommendedAction(
                    action="HOLD_GATE_BOL_SIGNOFF",
                    target=receiving_zone,
                    requires_approval=True,
                    detail="Enter PO number manually or retake clear packing slip photo.",
                )
            ],
            privacy_audit=privacy,
            telemetry=telemetry,
            evidence_hash=compute_evidence_hash({"request_id": request_id, "po_id": None}),
        )
        store.append_audit(
            request_id,
            project_id,
            "reconcile_gate_delivery",
            resp.verdict,
            resp.confidence,
            resp.needs_human_review,
            resp.evidence_hash,
            resp.model_dump_json(),
        )
        return resp

    all_po_lines = store.get_po_lines(project_id)
    target_po = observation.po_id.upper()
    po_lines = [r for r in all_po_lines if str(r["po_id"]).upper() == target_po]
    clean_po_obs = scrub_pii_text(observation.po_id, default_role="DRIVER-ANON").clean_text
    resolved_po_id = str(po_lines[0]["po_id"]) if po_lines else clean_po_obs
    effective_conf = clamp_confidence(0.94 * observation.ocr_quality)
    if (
        not po_lines
        or not observation.lines
        or should_escalate_to_human(min(observation.ocr_quality, effective_conf), 1)
    ):
        handoff_id = f"ho_{uuid.uuid4().hex[:10]}"
        reason = (
            f"PO '{resolved_po_id}' not found in {project_id}."
            if not po_lines
            else f"PO '{resolved_po_id}' missing delivery lines or OCR quality {observation.ocr_quality:.2f} too low."
        )
        store.create_handoff(
            handoff_id=handoff_id,
            project_id=project_id,
            tool="reconcile_gate_delivery",
            reason=reason,
            candidates=[],
        )
        cites = [
            Citation(
                source_type="purchase_order",
                doc_id=resolved_po_id,
                ref="PO lookup in project SQLite store",
            ),
            *ocr_cites,
        ]
        resp = SiteLensResponse(
            request_id=request_id,
            tool="reconcile_gate_delivery",
            project_id=project_id,
            status="NEEDS_HUMAN_REVIEW",
            verdict="AMBIGUOUS_HANDOFF",
            confidence=clamp_confidence(0.4 * observation.ocr_quality),
            needs_human_review=True,
            handoff_id=handoff_id,
            handoff_reason=reason,
            summary=f"Cannot verify {resolved_po_id} automatically; escalate to receiving clerk.",
            citations=cites,
            recommended_actions=[
                RecommendedAction(
                    action="HOLD_GATE_BOL_SIGNOFF",
                    target=receiving_zone,
                    requires_approval=True,
                    detail="Verify PO number and delivered quantities manually before signing BOL.",
                )
            ],
            privacy_audit=privacy,
            telemetry=telemetry,
            evidence_hash=compute_evidence_hash({"request_id": request_id, "po_id": resolved_po_id}),
        )
        store.append_audit(
            request_id,
            project_id,
            "reconcile_gate_delivery",
            resp.verdict,
            resp.confidence,
            resp.needs_human_review,
            resp.evidence_hash,
            resp.model_dump_json(),
        )
        return resp

    by_tag = {str(r["asset_tag"]).upper(): r for r in po_lines}
    by_sku = {str(r["sku"]).upper(): r for r in po_lines}
    zone_ctx_cache: dict[str, dict[str, Any]] = {}

    def _get_zone_ctx(zid: str) -> dict[str, Any]:
        if zid not in zone_ctx_cache:
            zone_ctx_cache[zid] = build_zone_context(store, project_id, zid)
        return zone_ctx_cache[zid]

    receiving_zone_ctx = _get_zone_ctx(receiving_zone)

    line_diffs: list[dict[str, Any]] = []
    discrepancies: list[Discrepancy] = []
    cites = []
    has_wrong_item = False
    has_short = False
    has_over = False

    # Aggregate split slip rows targeting the same PO line before reconciling
    aggregated_by_po_row: dict[str, tuple[dict[str, Any], int]] = {}
    unexpected_lines: list[DeliveredSlipLine] = []
    for slip_line in observation.lines:
        matched_row: dict[str, Any] | None = None
        if slip_line.asset_tag and slip_line.asset_tag.upper() in by_tag:
            matched_row = by_tag[slip_line.asset_tag.upper()]
        elif slip_line.sku and slip_line.sku.upper() in by_sku:
            matched_row = by_sku[slip_line.sku.upper()]

        if matched_row is None:
            unexpected_lines.append(slip_line)
        else:
            row_key = str(matched_row["id"])
            prev_qty = aggregated_by_po_row[row_key][1] if row_key in aggregated_by_po_row else 0
            aggregated_by_po_row[row_key] = (matched_row, prev_qty + slip_line.delivered_qty)

    for slip_line in unexpected_lines:
        has_wrong_item = True
        raw_item_label = str(slip_line.asset_tag or slip_line.sku or "UNSPECIFIED")
        scrubbed_item = scrub_pii_text(raw_item_label, default_role=clean_driver.clean_text)
        if scrubbed_item.pii_redacted:
            privacy = privacy.model_copy(update={"pii_redacted": True})
        clean_item_label = scrubbed_item.clean_text
        discrepancies.append(
            Discrepancy(
                code="WRONG_OR_UNEXPECTED_ITEM",
                severity="HIGH",
                observed=f"{clean_item_label} qty={slip_line.delivered_qty}",
                expected=f"Items listed on {resolved_po_id}",
                estimated_rework_risk="Unordered material accepted at gate",
            )
        )
        line_diffs.append(
            {
                "entity_type": "delivery_line",
                "po_id": resolved_po_id,
                "po_line": None,
                "asset_tag": clean_item_label,
                "ordered_qty": 0,
                "previously_received_qty": 0,
                "delivered_qty": slip_line.delivered_qty,
                "variance": slip_line.delivered_qty,
                "line_status": "UNEXPECTED_ITEM",
                "receiving_zone_id": receiving_zone,
                "receiving_zone_context": receiving_zone_ctx,
            }
        )

    for matched_row, total_delivered in aggregated_by_po_row.values():
        remaining, variance, l_status = reconcile_line_quantities(
            int(matched_row["ordered_qty"]),
            int(matched_row["previously_received_qty"]),
            total_delivered,
        )
        target_zone_id = str(matched_row.get("expected_zone_id") or "")
        target_zone_ctx = _get_zone_ctx(target_zone_id) if target_zone_id else None
        cites.append(
            Citation(
                source_type="purchase_order",
                doc_id=resolved_po_id,
                ref=(
                    f"Line {matched_row['line_number']} ({matched_row['asset_tag']}: "
                    f"open={remaining}, delivered={total_delivered})"
                ),
            )
        )
        line_diffs.append(
            {
                "entity_type": "delivery_line",
                "po_id": resolved_po_id,
                "po_line": matched_row["line_number"],
                "asset_tag": matched_row["asset_tag"],
                "sku": matched_row["sku"],
                "ordered_qty": matched_row["ordered_qty"],
                "previously_received_qty": matched_row["previously_received_qty"],
                "remaining_open_qty": remaining,
                "delivered_qty": total_delivered,
                "variance": variance,
                "line_status": l_status,
                "expected_zone_id": target_zone_id,
                "receiving_zone_id": receiving_zone,
                "receiving_zone_context": receiving_zone_ctx,
                "target_zone_context": target_zone_ctx,
            }
        )
        if l_status == "SHORT":
            has_short = True
            target_zone_ref = str(matched_row.get("expected_zone_id") or "target installation zone")
            discrepancies.append(
                Discrepancy(
                    code="SHORT_SHIPMENT",
                    severity="CRITICAL",
                    observed=f"{matched_row['asset_tag']}: {total_delivered} {matched_row['unit']}",
                    expected=(
                        f"{remaining} {matched_row['unit']} open on {resolved_po_id} L{matched_row['line_number']}"
                    ),
                    estimated_rework_risk=f"Holds installation work in {target_zone_ref}",
                )
            )
        elif l_status == "OVER":
            has_over = True
            discrepancies.append(
                Discrepancy(
                    code="OVER_SHIPMENT",
                    severity="MEDIUM",
                    observed=f"{matched_row['asset_tag']}: {total_delivered}",
                    expected=f"{remaining} open on {resolved_po_id} L{matched_row['line_number']}",
                    estimated_rework_risk="Over-billed or duplicate gate quantity delivered",
                )
            )

    # Catch PO lines omitted entirely from slip
    seen_tags = {d["asset_tag"] for d in line_diffs}
    for row in po_lines:
        if row["asset_tag"] not in seen_tags:
            remaining, variance, _ = reconcile_line_quantities(
                int(row["ordered_qty"]), int(row["previously_received_qty"]), 0
            )
            if remaining > 0:
                has_short = True
                discrepancies.append(
                    Discrepancy(
                        code="MISSING_LINE_ON_SLIP",
                        severity="HIGH",
                        observed=f"{row['asset_tag']}: 0 delivered",
                        expected=f"{remaining} {row['unit']} open on {resolved_po_id} L{row['line_number']}",
                    )
                )
                target_zone_id = str(row.get("expected_zone_id") or "")
                target_zone_ctx = _get_zone_ctx(target_zone_id) if target_zone_id else None
                line_diffs.append(
                    {
                        "entity_type": "delivery_line",
                        "po_id": resolved_po_id,
                        "po_line": row["line_number"],
                        "asset_tag": row["asset_tag"],
                        "sku": row["sku"],
                        "ordered_qty": row["ordered_qty"],
                        "previously_received_qty": row["previously_received_qty"],
                        "remaining_open_qty": remaining,
                        "delivered_qty": 0,
                        "variance": variance,
                        "line_status": "MISSING",
                        "expected_zone_id": target_zone_id,
                        "receiving_zone_id": receiving_zone,
                        "receiving_zone_context": receiving_zone_ctx,
                        "target_zone_context": target_zone_ctx,
                    }
                )

    cites.extend(ocr_cites)

    actions: list[RecommendedAction] = []
    needs_human_review = False
    escalated_handoff_id: str | None = None
    handoff_reason: str | None = None
    handoff_candidates: list[CandidateOption] = []
    if has_wrong_item:
        verdict = "WRONG_ITEM_HOLD"
        actions.append(
            RecommendedAction(
                action="HOLD_BOL_AND_FILE_OSD",
                target=resolved_po_id,
                requires_approval=True,
                detail="Do not sign BOL; verify unexpected SKU with vendor.",
            )
        )
        if observation.ocr_quality < 0.85:
            needs_human_review = True
            status = "NEEDS_HUMAN_REVIEW"
            escalated_handoff_id = f"ho_{uuid.uuid4().hex[:10]}"
            handoff_reason = (
                f"Unexpected item detected on {resolved_po_id} with OCR quality {observation.ocr_quality:.2f} < 0.85; "
                "confirm whether slip text was misread before finalizing gate hold."
            )
            handoff_candidates = [
                CandidateOption(
                    entity_id=str(r["id"]),
                    entity_type="po_line",
                    label=f"{r['asset_tag']} ({r['sku']}) - {r['po_id']} L{r['line_number']}",
                    score=round(1.0 / max(1, len(po_lines)), 2),
                    zone_id=str(r["expected_zone_id"]),
                    po_id=str(r["po_id"]),
                )
                for r in po_lines[:5]
            ]
            store.create_handoff(
                handoff_id=escalated_handoff_id,
                project_id=project_id,
                tool="reconcile_gate_delivery",
                reason=handoff_reason,
                candidates=[c.model_dump() for c in handoff_candidates],
            )
            summary = (
                f"Gate hold on {resolved_po_id}: unexpected item found with low OCR quality "
                f"({observation.ocr_quality:.2f}); escalated for human confirmation."
            )
            actions.append(
                RecommendedAction(
                    action="HUMAN_DISAMBIGUATION_REQUIRED",
                    target=escalated_handoff_id,
                    requires_approval=True,
                    detail="Confirm whether unexpected slip item is an OCR misread of an open PO line.",
                )
            )
        else:
            status = "ACTION_REQUIRED"
            summary = f"Gate hold on {resolved_po_id}: unexpected item found on packing slip."
    elif has_short:
        verdict = "SHORT_SHIPMENT_HOLD"
        status = "ACTION_REQUIRED"
        short_items = [d.observed for d in discrepancies if d.code in {"SHORT_SHIPMENT", "MISSING_LINE_ON_SLIP"}]
        summary = (
            f"HOLD BOL sign-off on {resolved_po_id}: short shipment detected "
            f"({'; '.join(short_items)}). OS&D claim drafted."
        )
        actions.extend(
            [
                RecommendedAction(
                    action="HOLD_GATE_BOL_SIGNOFF",
                    target=receiving_zone,
                    requires_approval=False,
                    detail="Note exact short count on carrier receipt before driver departure.",
                ),
                RecommendedAction(
                    action="SUBMIT_OSD_CLAIM_TO_VENDOR",
                    target=resolved_po_id,
                    requires_approval=True,
                    detail="Send Over/Short/Damaged claim for missing quantities.",
                ),
            ]
        )
    elif has_over:
        verdict = "WRONG_ITEM_HOLD"
        status = "ACTION_REQUIRED"
        summary = f"Hold BOL approval on {resolved_po_id}: over-shipment count exceeds open PO balance."
        actions.append(
            RecommendedAction(
                action="VERIFY_OVER_SHIPMENT_WITH_PM",
                target=resolved_po_id,
                requires_approval=True,
                detail="Confirm whether extra units represent an unlogged PO revision before signing.",
            )
        )
    else:
        verdict = "DELIVERY_COMPLETE"
        status = "OK"
        summary = f"All lines on {resolved_po_id} reconciled cleanly with zero shortages."
        actions.append(
            RecommendedAction(
                action="APPROVE_GATE_RECEIPT",
                target=resolved_po_id,
                requires_approval=True,
                detail="Cleared to sign BOL and move items to target staging zone.",
            )
        )

    confidence = clamp_confidence(0.94 * observation.ocr_quality)
    evidence_hash = compute_evidence_hash(
        {
            "request_id": request_id,
            "po_id": resolved_po_id,
            "verdict": verdict,
            "line_diffs": line_diffs,
        }
    )

    resp = SiteLensResponse(
        request_id=request_id,
        tool="reconcile_gate_delivery",
        project_id=project_id,
        status=status,  # type: ignore[arg-type]
        verdict=verdict,  # type: ignore[arg-type]
        confidence=confidence,
        needs_human_review=needs_human_review,
        handoff_id=escalated_handoff_id,
        handoff_reason=handoff_reason,
        candidates=handoff_candidates,
        summary=summary,
        matched_entities=line_diffs,
        discrepancies=discrepancies,
        citations=cites,
        recommended_actions=actions,
        privacy_audit=privacy,
        telemetry=telemetry,
        evidence_hash=evidence_hash,
    )
    store.append_audit(
        request_id,
        project_id,
        "reconcile_gate_delivery",
        resp.verdict,
        resp.confidence,
        resp.needs_human_review,
        resp.evidence_hash,
        resp.model_dump_json(),
    )
    return resp
