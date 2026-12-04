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
