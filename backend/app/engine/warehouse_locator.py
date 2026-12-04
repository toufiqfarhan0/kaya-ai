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
            resp.verdict,
            resp.confidence,
            resp.needs_human_review,
            resp.evidence_hash,
            resp.model_dump_json(),
        )
        return resp

    exact_tag_matches = [m for m in matches if str(m["asset_tag"]).upper() == q]
    if exact_tag_matches:
        matches = exact_tag_matches
    elif len(matches) > 1:
        handoff_id = f"ho_{uuid.uuid4().hex[:10]}"
        candidates = [
            CandidateOption(
                entity_id=f"{m['po_id']}:{m['po_line']}",
                entity_type="warehouse_item",
                label=f"{m['asset_tag']} at {m['rack_or_bay']} ({m['po_id']} L{m['po_line']})",
                score=round(1.0 / len(matches), 2),
                zone_id=str(m["storage_zone_id"]),
                po_id=str(m["po_id"]),
            )
            for m in matches[:5]
        ]
        store.create_handoff(
            handoff_id=handoff_id,
            project_id=project_id,
            tool="locate_material",
            reason=f"Query '{safe_query}' matched {len(matches)} staged inventory items.",
            candidates=[c.model_dump() for c in candidates],
        )
        resp = SiteLensResponse(
            request_id=request_id,
            tool="locate_material",
            project_id=project_id,
            status="NEEDS_HUMAN_REVIEW",
            verdict="AMBIGUOUS_HANDOFF",
            confidence=0.55,
            needs_human_review=True,
            handoff_id=handoff_id,
            handoff_reason=f"Multiple staged records match '{safe_query}'; confirm exact tag.",
            candidates=candidates,
            summary=f"Query '{safe_query}' matched {len(matches)} staged items; select one before dispatch.",
            matched_entities=matches,
            citations=[
                Citation(
                    source_type="warehouse",
                    doc_id=str(m["inventory_id"]),
                    ref=f"{m['asset_tag']} at {m['rack_or_bay']} ({m['po_id']})",
                )
                for m in matches[:4]
            ],
            recommended_actions=[
                RecommendedAction(
                    action="HUMAN_DISAMBIGUATION_REQUIRED",
                    target=handoff_id,
                    requires_approval=True,
                    detail="Select the exact inventory item to dispatch.",
                )
            ],
            privacy_audit=privacy,
            telemetry=telemetry,
            evidence_hash=compute_evidence_hash({"request_id": request_id, "query": safe_query, "count": len(matches)}),
        )
        store.append_audit(
            request_id,
            project_id,
            "locate_material",
            resp.verdict,
            resp.confidence,
            resp.needs_human_review,
            resp.evidence_hash,
            resp.model_dump_json(),
        )
        return resp

    first = matches[0]
    storage_zone = store.get_zone(project_id, str(first["storage_zone_id"]))
    target_zone = store.get_zone(project_id, str(first["target_zone_id"]))
    cites = [
        Citation(
            source_type="warehouse",
            doc_id=str(first["inventory_id"]),
            ref=f"{first['asset_tag']} at {first['rack_or_bay']} ({first['status']})",
        ),
        Citation(
            source_type="purchase_order",
            doc_id=str(first["po_id"]),
            ref=f"Line {first['po_line']} -> target {first['target_zone_id']}",
        ),
        Citation(
            source_type="schedule",
            doc_id=str(first["scheduled_activity_id"]),
            ref=f"Required for {first['scheduled_activity_id']}",
        ),
    ]
    if storage_zone:
        cites.append(
            Citation(
                source_type="drawing",
                doc_id=str(storage_zone["sheet"]),
                ref=f"Current staging {storage_zone['zone_id']} Grid {storage_zone['grid']}",
                url_or_path=str(storage_zone["svg_file"]),
            )
        )
    if target_zone and (not storage_zone or target_zone["zone_id"] != storage_zone["zone_id"]):
        cites.append(
            Citation(
                source_type="drawing",
                doc_id=str(target_zone["sheet"]),
                ref=f"Target install {target_zone['zone_id']} Grid {target_zone['grid']}",
                url_or_path=str(target_zone["svg_file"]),
            )
        )

    enriched_first = dict(first)
    if storage_zone:
        s_svg = str(storage_zone["svg_file"])
        enriched_first["storage_coords"] = {
            "zone_id": storage_zone["zone_id"],
            "sheet": storage_zone["sheet"],
            "grid": storage_zone["grid"],
            "svg_file": s_svg if s_svg.startswith("floorplans/") else f"floorplans/{s_svg}",
            "x": storage_zone["pin_x"],
            "y": storage_zone["pin_y"],
        }
    if target_zone:
        t_svg = str(target_zone["svg_file"])
        enriched_first["target_coords"] = {
            "zone_id": target_zone["zone_id"],
            "sheet": target_zone["sheet"],
            "grid": target_zone["grid"],
            "svg_file": t_svg if t_svg.startswith("floorplans/") else f"floorplans/{t_svg}",
            "x": target_zone["pin_x"],
            "y": target_zone["pin_y"],
        }
    enriched_matches = [enriched_first, *matches[1:]]

    summary = (
        f"{first['asset_tag']} ({first['po_id']} L{first['po_line']}) is staged at "
        f"{first['rack_or_bay']} ({first['storage_zone_id']}); target install zone is "
        f"{target_zone['zone_id'] if target_zone else first['target_zone_id']}."
    )
    resp = SiteLensResponse(
        request_id=request_id,
        tool="locate_material",
        project_id=project_id,
        status="OK",
        verdict="LOCATED",
        confidence=0.96,
        needs_human_review=False,
        summary=summary,
        matched_entities=enriched_matches,
        citations=cites,
        recommended_actions=[
            RecommendedAction(
                action="DISPATCH_TO_INSTALL_ZONE",
                target=str(first["target_zone_id"]),
                requires_approval=True,
                detail=f"Move from {first['rack_or_bay']} for {first['scheduled_activity_id']}.",
            )
        ],
        privacy_audit=privacy,
        telemetry=telemetry,
        evidence_hash=compute_evidence_hash({"request_id": request_id, "item": first}),
    )
    store.append_audit(
        request_id,
        project_id,
        "locate_material",
        resp.verdict,
        resp.confidence,
        resp.needs_human_review,
        resp.evidence_hash,
        resp.model_dump_json(),
    )
    return resp


def resolve_handoff_action(
    store: SiteLensStore,
    req: ResolveHandoffRequest,
    latency_ms: int = 3,
) -> SiteLensResponse:
    """Resolve an OPEN handoff idempotently and write an audited confirmation receipt."""
    request_id = f"sl_{uuid.uuid4().hex[:12]}"
    clean_reviewer = sanitize_actor_id(req.reviewer_role, default_role="PM-01")
    clean_notes = scrub_pii_text(req.notes, default_role=clean_reviewer.clean_text) if req.notes else None
    record, created_new = store.resolve_handoff_idempotent(
        handoff_id=req.handoff_id,
        selected_entity_id=req.selected_entity_id,
        decision=req.decision,
        reviewer_role=clean_reviewer.clean_text,
        idempotency_key=req.idempotency_key,
    )
    models = ["deterministic-entity-linker-v1"]
    telemetry = Telemetry(
        models_used=models,
        input_tokens=0,
        output_tokens=0,
        estimated_cost_usd=0.0,
        latency_ms=latency_ms,
        mode="local",
    )
    privacy = PrivacyAudit(
        pii_redacted=clean_reviewer.pii_redacted or (clean_notes.pii_redacted if clean_notes else False),
        person_tracking_disabled=True,
        synthetic_actor_id=clean_reviewer.clean_text,
    )
    project_id = str(record["project_id"])
    replay_note = "new resolution recorded" if created_new else "idempotent replay receipt"
    resp = SiteLensResponse(
        request_id=request_id,
        tool="resolve_human_handoff",
        project_id=project_id,
        status="OK",
        verdict="HANDOFF_RESOLVED",
        confidence=1.0,
        needs_human_review=False,
        handoff_id=str(record["handoff_id"]),
        summary=(
            f"Handoff {record['handoff_id']} resolved to '{record['selected_entity_id']}' "
            f"({record['decision']}) by {record['reviewer_role']} [{replay_note}]."
        ),
        matched_entities=[
            {
                "entity_type": "handoff_resolution",
                "handoff_id": record["handoff_id"],
                "selected_entity_id": record["selected_entity_id"],
                "decision": record["decision"],
                "idempotency_key": record["idempotency_key"],
                "created_new": created_new,
            }
        ],
        citations=[
            Citation(
                source_type="human_review",
                doc_id=str(record["handoff_id"]),
                ref=f"Confirmed {record['selected_entity_id']} ({replay_note})",
            )
        ],
        privacy_audit=privacy,
        telemetry=telemetry,
        evidence_hash=compute_evidence_hash(
            {
                "handoff_id": record["handoff_id"],
                "selected": record["selected_entity_id"],
                "idempotency_key": record["idempotency_key"],
            }
        ),
    )
    if created_new:
        store.append_audit(
            request_id,
            project_id,
            "resolve_human_handoff",
            resp.verdict,
            resp.confidence,
            resp.needs_human_review,
            resp.evidence_hash,
            resp.model_dump_json(),
        )
    return resp
