"""Spatial equipment verification against PO lines, drawings, and submittals."""

from __future__ import annotations

import json
import re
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
from app.engine.entity_linker import _norm, link_equipment_candidates, serials_ocr_equivalent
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
from app.privacy.sanitizer import scrub_pii_text

_VOLT_PREFIX_RE = re.compile(r"(\d+(?:/\d+)?)\s*(?:VAC|VDC|VOLTS|V)\b")


def _norm_voltage(val: str) -> str:
    upper_raw = val.upper()
    m = _VOLT_PREFIX_RE.search(upper_raw)
    if m:
        return m.group(1)
    upper = re.sub(r"[^A-Z0-9/]", "", upper_raw)
    upper = re.sub(r"(?:VAC|VDC|VOLTS|V)$", "", upper)
    return upper


def _model_equiv(obs_norm: str, exp_norm: str) -> bool:
    if obs_norm in exp_norm or exp_norm in obs_norm:
        return True
    if len(obs_norm) >= 8 and len(exp_norm) >= 8:
        return obs_norm.replace("O", "0") == exp_norm.replace("O", "0")
    return False


@dataclass(frozen=True)
class EquipmentObservation:
    """Normalized multimodal observation extracted from an image + optional hints."""

    source_label: str
    asset_tag: str | None
    serial: str | None
    model: str | None
    observed_zone_id: str | None
    observed_voltage: str | None
    ocr_quality: float
    ocr_bboxes: list[str]
    models_used: list[str]
    input_tokens: int
    output_tokens: int
    faces_blurred: int
    plates_blurred: int
    mode: str


def _boundary_match(needle: str, haystack: str) -> bool:
    if not needle:
        return False
    return re.search(rf"(?<![A-Z0-9]){re.escape(needle)}(?![A-Z0-9])", haystack) is not None


def resolve_zone_id(zones: list[dict[str, Any]], raw_hint: str | None) -> str | None:
    """Resolve noisy text or placard hints (e.g. 'Room 302') to a known drawing_zone id."""
    if not raw_hint:
        return None
    upper = raw_hint.upper()
    valid_ids = {str(z["zone_id"]) for z in zones}
    # Prefer longest exact zone_id match with boundaries (e.g., Z10 before Z1)
    for z in sorted(zones, key=lambda item: len(str(item["zone_id"])), reverse=True):
        zid = str(z["zone_id"]).upper()
        if _boundary_match(zid, upper):
            return str(z["zone_id"])
    # Match zone name, level, or drawing sheet inside the active project
    for z in sorted(zones, key=lambda item: len(str(item.get("name", ""))), reverse=True):
        zname = str(z.get("name", "")).upper()
        zsheet = str(z.get("sheet", "")).upper()
        if (len(zname) >= 3 and _boundary_match(zname, upper)) or (len(zsheet) >= 3 and _boundary_match(zsheet, upper)):
            return str(z["zone_id"])
    # Check Horizon room/level keywords only if that zone exists in the active project
    keyword_map = [
        (("302", "LEVEL 3", "L3-PLANT"), "L3-PLANT-302"),
        (("PENTHOUSE", "LEVEL 4", "L4-", "M-401"), "L4-PENTHOUSE-N"),
        (("201", "LEVEL 2", "L2-"), "L2-ELEC-201"),
        (("YARD-PAD", "NORTH PAD", "GENERATOR YARD"), "YARD-PAD-01"),
        (("GATE-B", "GATE B", "RECEIVING"), "GATE-B-RECEIVING"),
        (("WH-RACK", "WAREHOUSE"), "WH-RACK-B04"),
    ]
    for tokens, candidate in keyword_map:
        if candidate in valid_ids and any(tok in upper for tok in tokens):
            return candidate
    # Dynamic BYOD fallback: normalized zone_id / name matching when separators or casing differ
    hint_spaced = re.sub(r"[^A-Z0-9]+", " ", upper).strip()
    hint_compact = re.sub(r"[^A-Z0-9]", "", upper)
    for z in sorted(zones, key=lambda item: len(str(item["zone_id"])), reverse=True):
        zid_spaced = re.sub(r"[^A-Z0-9]+", " ", str(z["zone_id"]).upper()).strip()
        zid_compact = re.sub(r"[^A-Z0-9]", "", str(z["zone_id"]).upper())
        if (len(zid_spaced) >= 3 and _boundary_match(zid_spaced, hint_spaced)) or (
            len(zid_compact) >= 4 and zid_compact in hint_compact
        ):
            return str(z["zone_id"])
    for z in sorted(zones, key=lambda item: len(str(item.get("name", ""))), reverse=True):
        zname_spaced = re.sub(r"[^A-Z0-9]+", " ", str(z.get("name", "")).upper()).strip()
        zname_compact = re.sub(r"[^A-Z0-9]", "", str(z.get("name", "")).upper())
        if (len(zname_spaced) >= 3 and _boundary_match(zname_spaced, hint_spaced)) or (
            len(zname_compact) >= 5 and zname_compact in hint_compact
        ):
            return str(z["zone_id"])
    return None


def verify_equipment(
    store: SiteLensStore,
    *,
    project_id: str,
    observation: EquipmentObservation,
    latency_ms: int,
) -> SiteLensResponse:
    """Verify equipment identity, voltage spec, and physical room/floor against SQLite truth."""
    request_id = f"sl_{uuid.uuid4().hex[:12]}"
    raw_ocr_refs = observation.ocr_bboxes[:4] or ["No legible text regions detected"]
    scrubbed_ocr = [scrub_pii_text(ref, default_role="SUPT-01") for ref in raw_ocr_refs]
    ocr_redacted = any(res.pii_redacted for res in scrubbed_ocr)
    privacy = PrivacyAudit(
        faces_blurred=observation.faces_blurred,
        plates_blurred=observation.plates_blurred,
        pii_redacted=(observation.faces_blurred > 0 or observation.plates_blurred > 0 or ocr_redacted),
        person_tracking_disabled=True,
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

    ocr_citations = [
        Citation(
            source_type="image_ocr",
            doc_id=observation.source_label,
            ref=res.clean_text,
        )
        for res in scrubbed_ocr
    ]

    if not store.project_exists(project_id):
        payload_dict = {
            "request_id": request_id,
            "project_id": project_id,
            "verdict": "UNMATCHED_FLAG",
        }
        return SiteLensResponse(
            request_id=request_id,
            tool="verify_site_equipment",
            project_id=project_id,
            status="NO_MATCH",
            verdict="UNMATCHED_FLAG",
            confidence=0.0,
            needs_human_review=True,
            handoff_reason=f"Unknown project_id '{project_id}'",
            summary=f"Project '{project_id}' does not exist in SiteLens registry; zero records matched.",
            citations=[
                Citation(
                    source_type="project_registry",
                    doc_id="projects",
                    ref=f"Lookup failed for project_id={project_id}",
                )
            ],
            privacy_audit=privacy,
            telemetry=telemetry,
            evidence_hash=compute_evidence_hash(payload_dict),
        )

    po_lines = store.get_po_lines(project_id)
    zones = store.get_zones(project_id)
    resolved_zone = resolve_zone_id(zones, observation.observed_zone_id)

    candidates = link_equipment_candidates(
        po_lines,
        serial=observation.serial,
        asset_tag=observation.asset_tag,
        model=observation.model,
        ocr_quality=observation.ocr_quality,
    )

    if not candidates:
        illegible = (
            observation.ocr_quality < 0.55
            and not observation.asset_tag
            and not observation.serial
            and not observation.model
        )
        handoff_id = f"ho_{uuid.uuid4().hex[:10]}"
        reason = (
            "Image glare or blur prevented legible nameplate OCR; retake photo or select manually."
            if illegible
            else "Equipment tag/serial not found in project purchase orders."
        )
        store.create_handoff(
            handoff_id=handoff_id,
            project_id=project_id,
            tool="verify_site_equipment",
            reason=reason,
            candidates=[],
        )
        clean_tag = scrub_pii_text(observation.asset_tag or "unknown", default_role="SUPT-01").clean_text
        clean_serial = scrub_pii_text(observation.serial or "unknown", default_role="SUPT-01").clean_text
        summary = (
            "Nameplate unreadable due to glare/blur. Escalated to human reviewer instead of guessing."
            if illegible
            else (
                f"Unindexed equipment detected (tag={clean_tag}, "
                f"serial={clean_serial}). Flagged for human verification; no PO guessed."
            )
        )
        verdict = "AMBIGUOUS_HANDOFF" if illegible else "UNMATCHED_FLAG"
        status = "NEEDS_HUMAN_REVIEW" if illegible else "NO_MATCH"
        action_name = "RETAKE_GLARE_FREE_PHOTO" if illegible else "FLAG_UNINDEXED_EQUIPMENT"
        resp = SiteLensResponse(
            request_id=request_id,
            tool="verify_site_equipment",
            project_id=project_id,
            status=status,  # type: ignore[arg-type]
            verdict=verdict,  # type: ignore[arg-type]
            confidence=clamp_confidence(0.25 * observation.ocr_quality),
            needs_human_review=True,
            handoff_id=handoff_id,
            handoff_reason=reason,
            summary=summary,
            citations=ocr_citations,
            recommended_actions=[
                RecommendedAction(
                    action=action_name,
                    target=resolved_zone or "SITE-UNSPECIFIED",
                    requires_approval=True,
                    detail="Retake clear nameplate photo or confirm whether item belongs to a change order.",
                )
            ],
            privacy_audit=privacy,
            telemetry=telemetry,
            evidence_hash=compute_evidence_hash(
                {"request_id": request_id, "verdict": verdict, "obs": observation.serial}
            ),
        )
        store.append_audit(
            request_id,
            project_id,
            "verify_site_equipment",
            resp.verdict,
            resp.confidence,
            resp.needs_human_review,
            resp.evidence_hash,
            resp.model_dump_json(),
        )
        return resp

    top = candidates[0]
    escalate = should_escalate_to_human(top.score, len(candidates))

    if escalate:
        handoff_id = f"ho_{uuid.uuid4().hex[:10]}"
        cand_models = [
            CandidateOption(
                entity_id=str(c.po_line["id"]),
                entity_type="equipment",
                label=(
                    f"{c.po_line['asset_tag']} ({c.po_line['model']}) - "
                    f"{c.po_line['po_id']} L{c.po_line['line_number']}"
                ),
                score=clamp_confidence(c.score),
                zone_id=str(c.po_line["expected_zone_id"]),
                po_id=str(c.po_line["po_id"]),
            )
            for c in candidates[:5]
        ]
        store.create_handoff(
            handoff_id=handoff_id,
            project_id=project_id,
            tool="verify_site_equipment",
            reason=("Low OCR/match confidence or multiple candidate units match observation."),
            candidates=[c.model_dump() for c in cand_models],
        )
        cites = list(ocr_citations)
        for c in candidates[:3]:
            cites.append(
                Citation(
                    source_type="purchase_order",
                    doc_id=str(c.po_line["po_id"]),
                    ref=f"Line {c.po_line['line_number']} ({c.po_line['asset_tag']})",
                )
            )
        resp = SiteLensResponse(
            request_id=request_id,
            tool="verify_site_equipment",
            project_id=project_id,
            status="NEEDS_HUMAN_REVIEW",
            verdict="AMBIGUOUS_HANDOFF",
            confidence=clamp_confidence(top.score),
            needs_human_review=True,
            handoff_id=handoff_id,
            handoff_reason=(
                f"Top confidence {top.score:.2f} below 0.78 threshold or {len(candidates)} candidates tied."
            ),
            candidates=cand_models,
            summary=(
                "Image/tag observation could not be matched with high certainty. "
                "Escalated to human reviewer instead of guessing."
            ),
            citations=cites,
            recommended_actions=[
                RecommendedAction(
                    action="HUMAN_DISAMBIGUATION_REQUIRED",
                    target=handoff_id,
                    requires_approval=True,
                    detail="Select the exact asset tag or retake a glare-free nameplate photo.",
                )
            ],
            privacy_audit=privacy,
            telemetry=telemetry,
            evidence_hash=compute_evidence_hash(
                {"request_id": request_id, "handoff_id": handoff_id, "top": top.po_line["id"]}
            ),
        )
        store.append_audit(
            request_id,
            project_id,
            "verify_site_equipment",
            resp.verdict,
            resp.confidence,
            resp.needs_human_review,
            resp.evidence_hash,
            resp.model_dump_json(),
        )
        return resp

    # Confident unique match -> check location & voltage spec
    row = top.po_line
    expected_zone_id = str(row["expected_zone_id"])
    expected_zone = store.get_zone(project_id, expected_zone_id)
    observed_zone = store.get_zone(project_id, resolved_zone) if resolved_zone else None

    cites = [
        Citation(
            source_type="purchase_order",
            doc_id=str(row["po_id"]),
            ref=f"Line {row['line_number']} ({row['asset_tag']} -> {expected_zone_id})",
        )
    ]
    if expected_zone:
        cites.append(
            Citation(
                source_type="drawing",
                doc_id=str(expected_zone["sheet"]),
                ref=f"{expected_zone['rev']}, Grid {expected_zone['grid']}, {expected_zone['name']}",
                url_or_path=str(expected_zone["svg_file"]),
            )
        )
    discrepancies: list[Discrepancy] = []
    actions: list[RecommendedAction] = []
    sub_status = ""
    sub_requirements: list[str] = []
    if row.get("submittal_id"):
        sub = store.get_submittal(project_id, str(row["submittal_id"]))
        sub_status = str(sub.get("status", "")).upper() if sub else ""
        key_specs: dict[str, Any] = {}
        if sub:
            raw_specs = sub.get("key_specs")
            if isinstance(raw_specs, dict):
                key_specs = raw_specs
            elif isinstance(sub.get("key_specs_json"), str):
                try:
                    loaded_specs = json.loads(str(sub["key_specs_json"]))
                    if isinstance(loaded_specs, dict):
                        key_specs = loaded_specs
                except json.JSONDecodeError:
                    key_specs = {}
        if sub_status == "APPROVED_AS_NOTED":
            notes_val = key_specs.get("notes") or key_specs.get("note")
            sub_requirements.append(
                f"APPROVED_AS_NOTED: {notes_val}"
                if notes_val
                else "APPROVED_AS_NOTED: follow engineer markup conditions before installation"
            )
        _known_spec_labels = {
            "vibration_isolation": "Vibration isolation",
            "neutral_lug_kit": "Neutral lug kit",
            "short_circuit_kaic": "Short-circuit rating",
            "phase": "Phase",
            "cooling_capacity_tons": "Cooling capacity",
            "clearance": "Service clearance",
            "exhaust_pressure": "Exhaust pressure",
            "transfer_time": "Transfer time",
        }
        for spec_key, spec_val in key_specs.items():
            if spec_key in {"notes", "note", "voltage"} or spec_val is None or spec_val == "":
                continue
            label = _known_spec_labels.get(spec_key, spec_key.replace("_", " ").capitalize())
            if spec_key == "short_circuit_kaic":
                sub_requirements.append(f"{label}: {spec_val} kAIC")
            elif spec_key == "cooling_capacity_tons":
                sub_requirements.append(f"{label}: {spec_val} tons")
            else:
                sub_requirements.append(f"{label}: {spec_val}")

        status_label = f"Status {sub_status} | " if sub_status else ""
        cites.append(
            Citation(
                source_type="submittal",
                doc_id=str(row["submittal_id"]),
                ref=f"{status_label}Approved Rating {row['expected_voltage']} ({row['model']})",
            )
        )
        if sub and sub_status in {"REJECTED", "HOLD"}:
            discrepancies.append(
                Discrepancy(
                    code="SUBMITTAL_NOT_APPROVED",
                    severity="CRITICAL",
                    observed=f"Submittal {row['submittal_id']} status={sub['status']}",
                    expected="APPROVED submittal prior to installation",
                    estimated_rework_risk="Unapproved equipment installed on site",
                )
            )
        if sub_requirements:
            actions.append(
                RecommendedAction(
                    action="VERIFY_SUBMITTAL_REQUIREMENTS",
                    target=str(row["submittal_id"]),
                    requires_approval=(sub_status == "APPROVED_AS_NOTED"),
                    detail="; ".join(sub_requirements),
                )
            )
    cites.extend(ocr_citations)

    obs_serial_n = _norm(observation.serial)
    exp_serial_n = _norm(str(row.get("serial", "")))
    is_confusable_serial = (
        bool(obs_serial_n and exp_serial_n and exp_serial_n != "SN-TBD")
        and obs_serial_n != exp_serial_n
        and serials_ocr_equivalent(obs_serial_n, exp_serial_n)
    )
    if top.confusable_detail or is_confusable_serial:
        detail_str = top.confusable_detail or f"{obs_serial_n} -> {exp_serial_n}"
        cites.append(
            Citation(
                source_type="image_ocr",
                doc_id=observation.source_label,
                ref=f"OCR confusable normalized '{detail_str}' (-0.04 penalty)",
            )
        )

    if (
        obs_serial_n
        and exp_serial_n
        and exp_serial_n != "SN-TBD"
        and obs_serial_n != exp_serial_n
        and not is_confusable_serial
    ):
        clean_obs_serial = scrub_pii_text(observation.serial or "", default_role="SUPT-01")
        if clean_obs_serial.pii_redacted:
            privacy = privacy.model_copy(update={"pii_redacted": True})
        discrepancies.append(
            Discrepancy(
                code="SERIAL_MISMATCH",
                severity="HIGH",
                observed=f"S/N {clean_obs_serial.clean_text}",
                expected=f"PO S/N {row['serial']}",
                estimated_rework_risk="Wrong unit or swapped asset tag",
            )
        )
    obs_model_n = _norm(observation.model)
    exp_model_n = _norm(str(row.get("model", "")))
    if len(obs_model_n) >= 5 and len(exp_model_n) >= 5 and not _model_equiv(obs_model_n, exp_model_n):
        clean_obs_model = scrub_pii_text(observation.model or "", default_role="SUPT-01")
        if clean_obs_model.pii_redacted:
            privacy = privacy.model_copy(update={"pii_redacted": True})
        discrepancies.append(
            Discrepancy(
                code="MODEL_MISMATCH",
                severity="HIGH",
                observed=f"Model {clean_obs_model.clean_text}",
                expected=f"PO Model {row['model']}",
                estimated_rework_risk="Unapproved equipment model substitution",
            )
        )

    if resolved_zone and resolved_zone != expected_zone_id:
        obs_sheet = observed_zone["sheet"] if observed_zone else resolved_zone
        exp_sheet = expected_zone["sheet"] if expected_zone else expected_zone_id
        exp_grid = expected_zone["grid"] if expected_zone else "?"
        discrepancies.append(
            Discrepancy(
                code="LOCATION_MISMATCH",
                severity="CRITICAL",
                observed=f"{resolved_zone} (Sheet {obs_sheet})",
                expected=f"{expected_zone_id} (Sheet {exp_sheet} Grid {exp_grid})",
                estimated_rework_risk="Crane re-rigging + critical-path installation delay",
            )
        )
        actions.extend(
            [
                RecommendedAction(
                    action="HOLD_INSTALL",
                    target=resolved_zone,
                    requires_approval=False,
                    detail=f"Do NOT bolt {row['asset_tag']} in {resolved_zone}.",
                ),
                RecommendedAction(
                    action="NOTIFY_RIGGING_LEAD",
                    target="RIG-LEAD-01",
                    requires_approval=True,
                    detail=f"Relocate {row['asset_tag']} to {expected_zone_id} ({exp_sheet} Grid {exp_grid}).",
                ),
            ]
        )

    expected_v = str(row.get("expected_voltage", "N/A")).upper()
    if (
        observation.observed_voltage
        and expected_v != "N/A"
        and _norm_voltage(observation.observed_voltage) != _norm_voltage(expected_v)
    ):
        discrepancies.append(
            Discrepancy(
                code="VOLTAGE_SPEC_MISMATCH",
                severity="CRITICAL",
                observed=observation.observed_voltage.upper(),
                expected=expected_v,
                estimated_rework_risk="Equipment damage / failed energization inspection",
            )
        )
        actions.append(
            RecommendedAction(
                action="QUARANTINE_SPEC_NONCONFORMANCE",
                target=str(row["asset_tag"]),
                requires_approval=True,
                detail=f"Expected {expected_v} per {row.get('submittal_id') or row['po_id']}.",
            )
        )

    needs_human_review = False
    loc_handoff_id: str | None = None
    handoff_reason: str | None = None

    if any(d.code == "LOCATION_MISMATCH" for d in discrepancies):
        verdict = "WRONG_LOCATION_CRITICAL"
        status = "ACTION_REQUIRED"
        summary = (
            f"{row['asset_tag']} ({row['model']}, S/N {row['serial']}) is in "
            f"{resolved_zone}, but {row['po_id']} Line {row['line_number']} and Drawing "
            f"{expected_zone['sheet'] if expected_zone else expected_zone_id} specify "
            f"{expected_zone_id}. STOP installation immediately."
        )
    elif discrepancies:
        verdict = "SPEC_MISMATCH"
        status = "ACTION_REQUIRED"
        summary = (
            f"{row['asset_tag']} ({row['model']}) has a specification mismatch "
            f"against {row.get('submittal_id') or row['po_id']}."
        )
    elif resolved_zone is None:
        verdict = "AMBIGUOUS_HANDOFF"
        status = "NEEDS_HUMAN_REVIEW"
        needs_human_review = True
        loc_handoff_id = f"ho_{uuid.uuid4().hex[:10]}"
        safe_zone_note = (
            scrub_pii_text(observation.observed_zone_id, default_role="SUPT-01").clean_text
            if observation.observed_zone_id
            else "no placard"
        )
        handoff_reason = (
            f"Matched {row['asset_tag']} ({row['po_id']} Line {row['line_number']}), "
            f"but physical room/zone could not be verified ({safe_zone_note})."
        )
        store.create_handoff(
            handoff_id=loc_handoff_id,
            project_id=project_id,
            tool="verify_site_equipment",
            reason=handoff_reason,
            candidates=[
                {
                    "entity_id": str(row["id"]),
                    "entity_type": "po_line",
                    "label": f"{row['asset_tag']} expected at {expected_zone_id}",
                    "score": top.score,
                    "zone_id": expected_zone_id,
                    "po_id": str(row["po_id"]),
                }
            ],
        )
        summary = (
            f"Matched {row['asset_tag']} to {row['po_id']} Line {row['line_number']}, "
            f"but room placement could not be confirmed. Verify {expected_zone_id} before bolting."
        )
        actions.append(
            RecommendedAction(
                action="CONFIRM_LOCATION_BEFORE_BOLTING",
                target=expected_zone_id,
                requires_approval=True,
                detail=f"Take a photo showing the room placard or confirm {row['asset_tag']} is in {expected_zone_id}.",
            )
        )
    else:
        verdict = "VERIFIED_MATCH"
        status = "OK"
        summary = (
            f"Verified {row['asset_tag']} ({row['model']}, S/N {row['serial']}) in "
            f"{expected_zone_id} matching {row['po_id']} Line {row['line_number']}."
        )
        actions.append(
            RecommendedAction(
                action="CLEAR_FOR_INSTALLATION",
                target=expected_zone_id,
                requires_approval=False,
                detail=f"Proceed per Drawing {expected_zone['sheet'] if expected_zone else expected_zone_id}.",
            )
        )

    if sub_requirements:
        summary = f"{summary} Submittal notes ({row['submittal_id']}): {'; '.join(sub_requirements)}."

    expected_zone_ctx = build_zone_context(store, project_id, expected_zone_id)
    observed_zone_ctx = build_zone_context(store, project_id, resolved_zone) if resolved_zone else None

    matched_entity: dict[str, Any] = {
        "entity_type": "equipment",
        "id": row["id"],
        "asset_tag": row["asset_tag"],
        "model": row["model"],
        "serial": row["serial"],
        "po_id": row["po_id"],
        "po_line": row["line_number"],
        "observed_zone": resolved_zone,
        "observed_zone_context": observed_zone_ctx,
        "observed_coords": (
            {
                "sheet": observed_zone["sheet"],
                "grid": observed_zone["grid"],
                "svg_file": observed_zone["svg_file"],
                "x": observed_zone["pin_x"],
                "y": observed_zone["pin_y"],
            }
            if observed_zone
            else None
        ),
        "expected_zone": expected_zone_id,
        "expected_zone_context": expected_zone_ctx,
        "expected_coords": (
            {
                "sheet": expected_zone["sheet"],
                "grid": expected_zone["grid"],
                "svg_file": expected_zone["svg_file"],
                "x": expected_zone["pin_x"],
                "y": expected_zone["pin_y"],
            }
            if expected_zone
            else None
        ),
        **({"submittal_status": sub_status} if sub_status else {}),
        **({"submittal_requirements": sub_requirements} if sub_requirements else {}),
    }

    evidence_hash = compute_evidence_hash(
        {
            "request_id": request_id,
            "verdict": verdict,
            "matched_id": row["id"],
            "observed_zone": resolved_zone,
            "discrepancies": [d.model_dump() for d in discrepancies],
        }
    )

    resp = SiteLensResponse(
        request_id=request_id,
        tool="verify_site_equipment",
        project_id=project_id,
        status=status,  # type: ignore[arg-type]
        verdict=verdict,  # type: ignore[arg-type]
        confidence=clamp_confidence(top.score),
        needs_human_review=needs_human_review,
        handoff_id=loc_handoff_id,
        handoff_reason=handoff_reason,
        summary=summary,
        matched_entities=[matched_entity],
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
        "verify_site_equipment",
        resp.verdict,
        resp.confidence,
        resp.needs_human_review,
        resp.evidence_hash,
        resp.model_dump_json(),
    )
    return resp
