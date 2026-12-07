"""Warehouse locator and idempotent human handoff resolution workflows."""

from __future__ import annotations

import uuid
from typing import Any

from app.config import estimate_cost_usd
from app.db.store import SiteLensStore
from app.engine.confidence import compute_evidence_hash
from app.engine.zone_context import build_zone_context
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


def _zone_coords_payload(zone: dict[str, Any]) -> dict[str, Any]:
    """Serialize a drawing zone row into a normalized 2D CAD overlay coordinate payload."""
    svg = str(zone["svg_file"])
    return {
        "zone_id": zone["zone_id"],
        "sheet": zone["sheet"],
        "grid": zone["grid"],
        "svg_file": svg if svg.startswith("floorplans/") else f"floorplans/{svg}",
        "x": zone["pin_x"],
        "y": zone["pin_y"],
    }


def _enrich_warehouse_entity(
    store: SiteLensStore,
    project_id: str,
    row: dict[str, Any],
) -> tuple[dict[str, Any], dict[str, Any] | None, dict[str, Any] | None, list[dict[str, Any]]]:
    """Attach zone context and 2D CAD sheet coordinates to a staged warehouse record."""
    storage_zone = store.get_zone(project_id, str(row["storage_zone_id"]))
    target_zone = store.get_zone(project_id, str(row["target_zone_id"]))
    enriched = dict(row)
    storage_ctx = build_zone_context(store, project_id, str(row["storage_zone_id"]))
    target_ctx = build_zone_context(store, project_id, str(row["target_zone_id"]))
    nearby_in_storage = [
        item
        for item in storage_ctx["staged_here"]
        if str(item["inventory_id"]) != str(row["inventory_id"])
    ]
    same_target_items = [
        po
        for po in target_ctx["planned_po_items"]
        if str(po["asset_tag"]).upper() != str(row["asset_tag"]).upper()
    ]
    enriched["nearby_in_storage_zone"] = nearby_in_storage
    enriched["same_target_zone_items"] = same_target_items
    enriched["zone_schedule_activities"] = target_ctx["schedule_activities"]
    enriched["sibling_sheet_zones"] = target_ctx["sibling_sheet_zones"]
    if storage_zone:
        enriched["storage_coords"] = _zone_coords_payload(storage_zone)
    if target_zone:
        enriched["target_coords"] = _zone_coords_payload(target_zone)
    return enriched, storage_zone, target_zone, nearby_in_storage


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
        or q in str(item["storage_zone_id"]).upper()
        or q in str(item["target_zone_id"]).upper()
        or (
            str(item["asset_tag"]).upper() in po_by_tag
            and (
                q in str(po_by_tag[str(item["asset_tag"]).upper()]["serial"]).upper()
                or q in str(po_by_tag[str(item["asset_tag"]).upper()].get("sku", "")).upper()
                or q in str(po_by_tag[str(item["asset_tag"]).upper()].get("description", "")).upper()
            )
        )
    ]

    if not matches:
        # Track 02 PO/zone fallback: even before warehouse staging, surface indexed PO/target zone info
        po_hits = [
            r
            for r in po_lines
            if q in str(r["asset_tag"]).upper()
            or q in str(r["po_id"]).upper()
            or q in str(r.get("sku", "")).upper()
            or q in str(r.get("expected_zone_id", "")).upper()
            or q in str(r.get("description", "")).upper()
        ]
        if len(po_hits) == 1:
            po = po_hits[0]
            exp_z_id = str(po["expected_zone_id"])
            exp_z = store.get_zone(project_id, exp_z_id)
            z_ctx = build_zone_context(store, project_id, exp_z_id)
            planned_entity: dict[str, Any] = {
                "entity_type": "po_line",
                "asset_tag": po["asset_tag"],
                "po_id": po["po_id"],
                "po_line": po["line_number"],
                "rack_or_bay": f"Pending ({po['po_status']})",
                "storage_zone_id": exp_z_id,
                "target_zone_id": exp_z_id,
                "status": po["po_status"],
                "nearby_in_storage_zone": z_ctx["staged_here"],
                "same_target_zone_items": z_ctx["planned_po_items"],
                "zone_schedule_activities": z_ctx["schedule_activities"],
                "sibling_sheet_zones": z_ctx["sibling_sheet_zones"],
            }
            if exp_z:
                t_svg = str(exp_z["svg_file"])
                planned_entity["target_coords"] = {
                    "zone_id": exp_z["zone_id"],
                    "sheet": exp_z["sheet"],
                    "grid": exp_z["grid"],
                    "svg_file": t_svg if t_svg.startswith("floorplans/") else f"floorplans/{t_svg}",
                    "x": exp_z["pin_x"],
                    "y": exp_z["pin_y"],
                }
            po_cites = [
                Citation(
                    source_type="purchase_order",
                    doc_id=str(po["po_id"]),
                    ref=f"Line {po['line_number']} ({po['asset_tag']}, status={po['po_status']}) -> {exp_z_id}",
                )
            ]
            if exp_z:
                po_cites.append(
                    Citation(
                        source_type="drawing",
                        doc_id=str(exp_z["sheet"]),
                        ref=f"Target install {exp_z['zone_id']} Grid {exp_z['grid']}",
                        url_or_path=str(exp_z["svg_file"]),
                    )
                )
            resp = SiteLensResponse(
                request_id=request_id,
                tool="locate_material",
                project_id=project_id,
                status="OK",
                verdict="LOCATED",
                confidence=0.88,
                needs_human_review=False,
                summary=(
                    f"{po['asset_tag']} ({po['po_id']} L{po['line_number']}) is not yet staged in a warehouse rack "
                    f"(PO status: {po['po_status']}); expected at {exp_z_id}."
                ),
                matched_entities=[planned_entity],
                citations=po_cites,
                recommended_actions=[
                    RecommendedAction(
                        action="TRACK_DELIVERY_TO_ZONE",
                        target=exp_z_id,
                        requires_approval=False,
                        detail=f"Track {po['po_id']} arrival before {exp_z_id} work starts.",
                    )
                ],
                privacy_audit=privacy,
                telemetry=telemetry,
                evidence_hash=compute_evidence_hash({"request_id": request_id, "po": po["id"]}),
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

        if len(po_hits) > 1:
            candidates_multi: list[CandidateOption] = []
            cites_multi: list[Citation] = []
            for p_row in po_hits[:5]:
                ez = str(p_row["expected_zone_id"])
                candidates_multi.append(
                    CandidateOption(
                        entity_id=str(p_row["id"]),
                        entity_type="po_line",
                        label=(
                            f"{p_row['asset_tag']} — {p_row['description']} "
                            f"({p_row['po_id']} L{p_row['line_number']})"
                        ),
                        score=0.65,
                        zone_id=ez,
                    )
                )
                cites_multi.append(
                    Citation(
                        source_type="purchase_order",
                        doc_id=str(p_row["po_id"]),
                        ref=f"Line {p_row['line_number']} ({p_row['asset_tag']}, status={p_row['po_status']}) -> {ez}",
                    )
                )
            handoff_id = f"ho_{uuid.uuid4().hex[:10]}"
            reason = (
                f"'{safe_query}' matched {len(po_hits)} ordered PO lines not yet staged in a rack. "
                "Select the specific item to track."
            )
            store.create_handoff(
                handoff_id=handoff_id,
                project_id=project_id,
                tool="locate_material",
                reason=reason,
                candidates=[c.model_dump() for c in candidates_multi],
            )
            multi_resp = SiteLensResponse(
                request_id=request_id,
                tool="locate_material",
                project_id=project_id,
                status="NEEDS_HUMAN_REVIEW",
                verdict="AMBIGUOUS_HANDOFF",
                confidence=0.65,
                needs_human_review=True,
                handoff_id=handoff_id,
                handoff_reason=reason,
                summary=(
                    f"'{safe_query}' matches {len(po_hits)} open PO items pending rack staging; "
                    "choose which item to inspect."
                ),
                candidates=candidates_multi,
                citations=cites_multi,
                recommended_actions=[
                    RecommendedAction(
                        action="SELECT_PO_CANDIDATE",
                        target=handoff_id,
                        requires_approval=True,
                        detail="Select one of the matching PO lines to lock tracking and check zone readiness.",
                    )
                ],
                privacy_audit=privacy,
                telemetry=telemetry,
                evidence_hash=compute_evidence_hash({"request_id": request_id, "multi": safe_query}),
            )
            store.append_audit(
                request_id,
                project_id,
                "locate_material",
                multi_resp.verdict,
                multi_resp.confidence,
                multi_resp.needs_human_review,
                multi_resp.evidence_hash,
                multi_resp.model_dump_json(),
            )
            return multi_resp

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
        enriched_ambiguous, ambig_storage_zone, _, _ = _enrich_warehouse_entity(store, project_id, matches[0])
        ambig_citations = [
            Citation(
                source_type="warehouse",
                doc_id=str(m["inventory_id"]),
                ref=f"{m['asset_tag']} at {m['rack_or_bay']} ({m['po_id']})",
            )
            for m in matches[:4]
        ]
        if ambig_storage_zone:
            ambig_citations.append(
                Citation(
                    source_type="drawing",
                    doc_id=str(ambig_storage_zone["sheet"]),
                    ref=f"Matched staging zone {ambig_storage_zone['zone_id']} Grid {ambig_storage_zone['grid']}",
                    url_or_path=str(ambig_storage_zone["svg_file"]),
                )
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
            matched_entities=[enriched_ambiguous, *matches[1:]],
            citations=ambig_citations,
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
    enriched_first, storage_zone, target_zone, nearby_in_storage = _enrich_warehouse_entity(
        store, project_id, first
    )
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

    if nearby_in_storage:
        cites.append(
            Citation(
                source_type="warehouse",
                doc_id=str(first["storage_zone_id"]),
                ref=f"{len(nearby_in_storage)} co-located item(s) nearby in {first['storage_zone_id']}",
            )
        )
    enriched_matches = [enriched_first, *matches[1:]]

    nearby_summary = (
        f" Nearby in {first['storage_zone_id']}: {', '.join(str(n['asset_tag']) for n in nearby_in_storage[:3])}."
        if nearby_in_storage
        else ""
    )
    summary = (
        f"{first['asset_tag']} ({first['po_id']} L{first['po_line']}) is staged at "
        f"{first['rack_or_bay']} ({first['storage_zone_id']}); target install zone is "
        f"{target_zone['zone_id'] if target_zone else first['target_zone_id']}.{nearby_summary}"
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
    clean_selected = scrub_pii_text(req.selected_entity_id, default_role=clean_reviewer.clean_text)
    safe_selected_id = clean_selected.clean_text
    record, created_new = store.resolve_handoff_idempotent(
        handoff_id=req.handoff_id,
        selected_entity_id=safe_selected_id,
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
        pii_redacted=(
            clean_reviewer.pii_redacted
            or clean_selected.pii_redacted
            or (clean_notes.pii_redacted if clean_notes else False)
        ),
        person_tracking_disabled=True,
        synthetic_actor_id=clean_reviewer.clean_text,
    )
    project_id = str(record["project_id"])
    replay_note = "new resolution recorded" if created_new else "idempotent replay receipt"

    # Derive plain-English downstream next step when confirming a PO/equipment candidate
    follow_up_actions: list[RecommendedAction] = []
    if req.decision == "REJECT_FLAG":
        follow_up_actions.append(
            RecommendedAction(
                action="FLAG_FOR_PM_REVIEW",
                target=clean_reviewer.clean_text,
                requires_approval=True,
                detail="Flagged for PM/procurement verification — none of the listed candidates matched cleanly.",
            )
        )
    else:
        matched_po = next(
            (
                r
                for r in store.get_po_lines(project_id)
                if str(r["id"]) == safe_selected_id or str(r["asset_tag"]).upper() == safe_selected_id.upper()
            ),
            None,
        )
        if matched_po is not None:
            follow_up_actions.append(
                RecommendedAction(
                    action="CONFIRM_LOCATION_BEFORE_BOLTING"
                    if req.decision == "CONFIRM_LOCATION"
                    else "DISPATCH_TO_INSTALL_ZONE",
                    target=str(matched_po["expected_zone_id"]),
                    requires_approval=False,
                    detail=(
                        f"Confirmed {matched_po['asset_tag']} ({matched_po['po_id']} Line {matched_po['line_number']}) "
                        f"for {matched_po['expected_zone_id']}."
                    ),
                )
            )

    notes_suffix = f" Note: {clean_notes.clean_text}" if clean_notes else ""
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
            f"({record['decision']}) by {record['reviewer_role']} [{replay_note}].{notes_suffix}"
        ),
        matched_entities=[
            {
                "entity_type": "handoff_resolution",
                "handoff_id": record["handoff_id"],
                "selected_entity_id": record["selected_entity_id"],
                "decision": record["decision"],
                "idempotency_key": record["idempotency_key"],
                "created_new": created_new,
                **({"notes": clean_notes.clean_text} if clean_notes else {}),
            }
        ],
        citations=[
            Citation(
                source_type="human_review",
                doc_id=str(record["handoff_id"]),
                ref=(
                    f"Flagged {record['selected_entity_id']} for PM review ({replay_note})"
                    if record["decision"] == "REJECT_FLAG"
                    else f"Confirmed {record['selected_entity_id']} ({replay_note})"
                ),
            )
        ],
        recommended_actions=follow_up_actions,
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
