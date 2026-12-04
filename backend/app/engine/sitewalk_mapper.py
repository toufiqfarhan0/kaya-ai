"""Site-walk voice transcript to structured ledger mapper with ambiguity detection."""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from typing import Any

from app.config import estimate_cost_usd
from app.db.store import SiteLensStore
from app.engine.confidence import compute_evidence_hash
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

_WORD_NUMBERS: dict[str, int] = {
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
    "eleven": 11,
    "twelve": 12,
    "thirteen": 13,
    "fourteen": 14,
}
_DAY_SLIP_RE = re.compile(
    r"\b(?:slipp?ed|slip|delay(?:ed)?(?:\s+by)?)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen)\s+days?\b"
    r"|\b(\d+)-day\s+delay\b",
    re.IGNORECASE,
)
_DAY_EARLY_RE = re.compile(
    r"\b(?:(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+days?\s+(?:early|ahead(?:\s+of\s+schedule)?)"
    r"|(?:early|ahead(?:\s+of\s+schedule)?)\s*(?:by\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten)?\s*days?)\b",
    re.IGNORECASE,
)


def _parse_day_count(token: str) -> int:
    low = token.strip().lower()
    if low.isdigit():
        return int(low)
    return _WORD_NUMBERS.get(low, 0)


def _has_token(token: str, haystack: str) -> bool:
    if not token:
        return False
    return re.search(rf"(?<![A-Z0-9]){re.escape(token)}(?![A-Z0-9])", haystack) is not None


@dataclass(frozen=True)
class TranscriptSegment:
    """Single timestamped speaker segment from a site walk recording."""

    start_ms: int
    end_ms: int
    speaker: str
    text: str


@dataclass(frozen=True)
class AudioObservation:
    """Extracted transcript segments and model telemetry from site-walk audio."""

    source_label: str
    segments: list[TranscriptSegment]
    models_used: list[str]
    input_tokens: int
    output_tokens: int
    mode: str


def _fmt_ts(start_ms: int, end_ms: int) -> str:
    s_sec = max(0, start_ms) // 1000
    e_sec = max(s_sec, end_ms // 1000)
    return f"[{s_sec // 60:02d}:{s_sec % 60:02d}–{e_sec // 60:02d}:{e_sec % 60:02d}]"


def map_site_walk(
    store: SiteLensStore,
    *,
    project_id: str,
    observation: AudioObservation,
    speaker_role: str,
    latency_ms: int,
) -> SiteLensResponse:
    """Convert synthetic site-walk audio segments into cited ledger actions & ambiguity flags."""
    request_id = f"sl_{uuid.uuid4().hex[:12]}"
    clean_speaker = sanitize_actor_id(speaker_role, default_role="SUPT-01")
    models = list(dict.fromkeys([*observation.models_used, "deterministic-entity-linker-v1"]))
    telemetry = Telemetry(
        models_used=models,
        input_tokens=observation.input_tokens,
        output_tokens=observation.output_tokens,
        estimated_cost_usd=estimate_cost_usd(models, observation.input_tokens, observation.output_tokens),
        latency_ms=latency_ms,
        mode="hybrid" if observation.mode == "hybrid" else "local",
    )

    if not store.project_exists(project_id) or not observation.segments:
        return SiteLensResponse(
            request_id=request_id,
            tool="process_site_walk_audio",
            project_id=project_id,
            status="NO_MATCH",
            verdict="NO_SYSTEM_ENTITIES_FOUND",
            confidence=0.2,
            needs_human_review=True,
            handoff_reason="Project missing or no audio segments extracted.",
            summary="No actionable construction entities detected in audio.",
            citations=[
                Citation(
                    source_type="audio_segment",
                    doc_id=observation.source_label,
                    ref="Empty or unrecognized audio transcript",
                )
            ],
            privacy_audit=PrivacyAudit(
                pii_redacted=clean_speaker.pii_redacted,
                person_tracking_disabled=True,
                synthetic_actor_id=clean_speaker.clean_text,
            ),
            telemetry=telemetry,
            evidence_hash=compute_evidence_hash({"request_id": request_id, "segments": 0}),
        )

    po_lines = store.get_po_lines(project_id)
    activities = store.get_schedule_activities(project_id)

    matched_entities: list[dict[str, Any]] = []
    discrepancies: list[Discrepancy] = []
    citations: list[Citation] = []
    actions: list[RecommendedAction] = []
    ambiguous_candidates: list[CandidateOption] = []
    ambiguous_seen_ids: set[str] = set()
    pii_was_redacted = clean_speaker.pii_redacted

    for seg in observation.segments:
        seg_speaker_clean = sanitize_actor_id(seg.speaker, default_role=clean_speaker.clean_text)
        scrubbed = scrub_pii_text(seg.text, default_role=seg_speaker_clean.clean_text)
        pii_was_redacted = pii_was_redacted or seg_speaker_clean.pii_redacted or scrubbed.pii_redacted
        text = scrubbed.clean_text
        upper = text.upper()
        ts_ref = _fmt_ts(seg.start_ms, seg.end_ms)

        citations.append(
            Citation(
                source_type="audio_segment",
                doc_id=observation.source_label,
                ref=f'{ts_ref} ({seg_speaker_clean.clean_text}): "{text}"',
            )
        )

        # Direct boundary-safe tag or activity ID mentions
        seg_po_hits = [r for r in po_lines if _has_token(str(r["asset_tag"]).upper(), upper)]
        seg_act_hits = [a for a in activities if _has_token(str(a["activity_id"]).upper(), upper)]

        slip_m = _DAY_SLIP_RE.search(text)
        early_m = _DAY_EARLY_RE.search(text)
        slip_days = _parse_day_count((slip_m.group(1) or slip_m.group(2)) if slip_m else "0")
        early_token = (early_m.group(1) or early_m.group(2)) if early_m else None
        early_days = (_parse_day_count(early_token) if early_token else 1) if early_m else 0

        for act in seg_act_hits:
            delta = slip_days if slip_m else (-early_days if early_m else 0)
            citations.append(
                Citation(
                    source_type="schedule",
                    doc_id=str(act["activity_id"]),
                    ref=f"{act['title']} (float={act['float_days']}d)",
                )
            )
            matched_entities.append(
                {
                    "entity_type": "schedule_activity",
                    "activity_id": act["activity_id"],
                    "title": act["title"],
                    "timestamp": ts_ref,
                    "delta_days": delta,
                }
            )
            if delta > 0:
                discrepancies.append(
                    Discrepancy(
                        code="SCHEDULE_SLIP_REPORTED",
                        severity="CRITICAL" if delta > int(act["float_days"]) else "HIGH",
                        observed=f"+{delta}d slip reported at {ts_ref}",
                        expected=f"Planned finish {act['planned_finish']} (float {act['float_days']}d)",
                        estimated_rework_risk=(
                            f"Negative float threatens schedule activity {act['activity_id']} ({act['zone_id']})"
                        ),
                    )
                )
                actions.append(
                    RecommendedAction(
                        action="PROPOSE_SCHEDULE_UPDATE",
                        target=str(act["activity_id"]),
                        requires_approval=True,
                        detail=f"Update {act['activity_id']} by +{delta} days per {ts_ref}.",
                    )
                )

        for po in seg_po_hits:
            citations.append(
                Citation(
                    source_type="purchase_order",
                    doc_id=str(po["po_id"]),
                    ref=f"Line {po['line_number']} ({po['asset_tag']})",
                )
            )
            matched_entities.append(
                {
                    "entity_type": "po_line",
                    "id": po["id"],
                    "asset_tag": po["asset_tag"],
                    "po_id": po["po_id"],
                    "timestamp": ts_ref,
                    "note": text,
                }
            )
            if early_m:
                actions.append(
                    RecommendedAction(
                        action="LOG_SITE_READINESS",
                        target=str(po["asset_tag"]),
                        requires_approval=True,
                        detail=f"Site ready early per {ts_ref}: {text}",
                    )
                )

        # Dynamic ambiguity detection: vendor or zone mention matching >= 2 PO items with no direct asset_tag
        if not seg_po_hits:
            candidate_group: list[dict[str, Any]] = []
            if "SCHNEIDER" in upper and ("PANEL" in upper or "LEVEL 2" in upper):
                candidate_group = [
                    r
                    for r in po_lines
                    if "SCHNEIDER" in str(r["vendor"]).upper()
                    and "PANEL" in str(r["model"]).upper()
                    and "L2" in str(r["expected_zone_id"]).upper()
                ]
            else:
                stop_words = {
                    "MISSING",
                    "LEVEL",
                    "WAITING",
                    "PANEL",
                    "FLOOR",
                    "CHECK",
                    "ROOM",
                    "AREA",
                    "NORTH",
                    "SOUTH",
                    "SYSTEM",
                    "EQUIPMENT",
                    "STATUS",
                    "UPDATE",
                    "DELAY",
                    "TODAY",
                    "TOMORROW",
                    "EARLY",
                    "LATE",
                }
                words = {w for w in re.findall(r"[A-Z]{4,}", upper) if w not in stop_words}
                if words:
                    vendor_or_desc = [
                        r
                        for r in po_lines
                        if any(
                            w in str(r.get("vendor", "")).upper() or w in str(r.get("description", "")).upper()
                            for w in words
                        )
                    ]
                    if len(vendor_or_desc) >= 2:
                        candidate_group = vendor_or_desc

            if len(candidate_group) >= 2:
                tags_preview = " or ".join(str(p["asset_tag"]) for p in candidate_group[:3])
                for p in candidate_group:
                    eid = str(p["id"])
                    if eid not in ambiguous_seen_ids:
                        ambiguous_seen_ids.add(eid)
                        ambiguous_candidates.append(
                            CandidateOption(
                                entity_id=eid,
                                entity_type="po_line",
                                label=f"{p['asset_tag']} ({p['description']}) - {p['po_id']} L{p['line_number']}",
                                score=round(1.0 / len(candidate_group), 2),
                                zone_id=str(p["expected_zone_id"]),
                                po_id=str(p["po_id"]),
                            )
                        )
                    citations.append(
                        Citation(
                            source_type="purchase_order",
                            doc_id=str(p["po_id"]),
                            ref=f"Line {p['line_number']} ({p['asset_tag']}) candidate at {ts_ref}",
                        )
                    )
                discrepancies.append(
                    Discrepancy(
                        code="AMBIGUOUS_SPOKEN_ENTITY",
                        severity="MEDIUM",
                        observed=f'Spoken reference at {ts_ref}: "{text}"',
                        expected=f"Exact asset tag ({tags_preview})",
                    )
                )

    handoff_id: str | None = None
    if ambiguous_candidates:
        handoff_id = f"ho_{uuid.uuid4().hex[:10]}"
        candidate_tags = ", ".join(c.label.split(" ")[0] for c in ambiguous_candidates)
        store.create_handoff(
            handoff_id=handoff_id,
            project_id=project_id,
            tool="process_site_walk_audio",
            reason=f"Spoken site-walk reference matches {len(ambiguous_candidates)} items ({candidate_tags}).",
            candidates=[c.model_dump() for c in ambiguous_candidates],
        )
        actions.append(
            RecommendedAction(
                action="HUMAN_DISAMBIGUATION_REQUIRED",
                target=handoff_id,
                requires_approval=True,
                detail=f"Confirm which asset tag applies ({candidate_tags}).",
            )
        )
        verdict = "CONTAINS_AMBIGUITIES_REVIEW"
        status = "NEEDS_HUMAN_REVIEW"
        confidence = 0.68
        needs_review = True
        handoff_reason: str | None = (
            f"Ambiguous spoken reference matches {len(ambiguous_candidates)} candidate items ({candidate_tags})."
        )
        summary = (
            f"Extracted {len(matched_entities)} verified site-walk updates and flagged "
            f"1 ambiguous reference ({', '.join(c.entity_id for c in ambiguous_candidates)}) for human choice."
        )
    elif matched_entities:
        verdict = "ACTIONS_EXTRACTED"
        status = "ACTION_REQUIRED" if actions else "OK"
        confidence = 0.91
        needs_review = False
        handoff_reason = None
        summary = f"Extracted {len(matched_entities)} verified site-walk records with timestamps."
    else:
        verdict = "NO_SYSTEM_ENTITIES_FOUND"
        status = "NO_MATCH"
        confidence = 0.30
        needs_review = True
        handoff_reason = "Transcript contained no known asset tags or schedule activity IDs."
        summary = "No project equipment or schedule entities matched the audio recording."

    resp = SiteLensResponse(
        request_id=request_id,
        tool="process_site_walk_audio",
        project_id=project_id,
        status=status,  # type: ignore[arg-type]
        verdict=verdict,  # type: ignore[arg-type]
        confidence=confidence,
        needs_human_review=needs_review,
        handoff_id=handoff_id,
        handoff_reason=handoff_reason,
        candidates=ambiguous_candidates,
        summary=summary,
        matched_entities=matched_entities,
        discrepancies=discrepancies,
        citations=citations,
        recommended_actions=actions,
        privacy_audit=PrivacyAudit(
            pii_redacted=pii_was_redacted,
            person_tracking_disabled=True,
            synthetic_actor_id=clean_speaker.clean_text,
        ),
        telemetry=telemetry,
        evidence_hash=compute_evidence_hash(
            {
                "request_id": request_id,
                "verdict": verdict,
                "matched_entities": matched_entities,
                "handoff_id": handoff_id,
            }
        ),
    )
    store.append_audit(
        request_id,
        project_id,
        "process_site_walk_audio",
        resp.verdict,
        resp.confidence,
        resp.needs_human_review,
        resp.evidence_hash,
        resp.model_dump_json(),
    )
    return resp
