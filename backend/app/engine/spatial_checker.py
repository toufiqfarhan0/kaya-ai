"""Spatial equipment verification against PO lines, drawings, and submittals."""

from __future__ import annotations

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
from app.engine.entity_linker import _norm, link_equipment_candidates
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
        summary = (
            "Nameplate unreadable due to glare/blur. Escalated to human reviewer instead of guessing."
            if illegible
            else (
                f"Unindexed equipment detected (tag={observation.asset_tag or 'unknown'}, "
                f"serial={observation.serial or 'unknown'}). Flagged for human verification; no PO guessed."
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
