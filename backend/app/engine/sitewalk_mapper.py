"""Site-walk voice transcript to structured ledger mapper with ambiguity detection."""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from typing import Any

from app.config import estimate_cost_usd
from app.db.store import SiteLensStore
from app.engine.confidence import compute_evidence_hash
from app.engine.spatial_checker import resolve_zone_id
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
_NUM_WORD_RE = r"\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen"
_DAY_SLIP_RE = re.compile(
    rf"\b(?:(?:slipp?ed|slip|delay(?:ed)?|pushed\s+back|moved\s+(?:out|back)|postponed|held\s+up|extended)(?:\s+by)?|(?:late|behind)(?:\s+schedule)?\s+by)\s+({_NUM_WORD_RE})\s+days?\b"
    r"|\b(\d+)-day\s+delay\b"
    rf"|\b({_NUM_WORD_RE})\s+days?\s+(?:late|behind(?:\s+schedule)?)\b",
    re.IGNORECASE,
)
_DISJUNCTION_RE = re.compile(r"\b(?:OR\b|VERSUS\b|VS(?:\.|\b))", re.IGNORECASE)
_DAY_EARLY_RE = re.compile(
    r"\b(?:(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+days?\s+(?:early|ahead(?:\s+of\s+schedule)?)"
    r"|(?:early|ahead(?:\s+of\s+schedule)?)\s*(?:by\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten)?\s*days?)\b",
    re.IGNORECASE,
)
_DECISION_RE = re.compile(
    r"\b(decided|approved|hold|rerouted?|relocated?|expedited?)\b",
    re.IGNORECASE,
)
_DECISION_ACTION_MAP: dict[str, tuple[str, bool]] = {
    "decided": ("LOG_FIELD_DECISION", True),
    "approved": ("RECORD_FIELD_APPROVAL", False),
    "hold": ("FIELD_HOLD_REQUESTED", True),
    "reroute": ("FIELD_REROUTE_REQUESTED", True),
    "rerouted": ("FIELD_REROUTE_REQUESTED", True),
    "relocate": ("FIELD_RELOCATE_REQUESTED", True),
    "relocated": ("FIELD_RELOCATE_REQUESTED", True),
    "expedite": ("FIELD_EXPEDITE_REQUESTED", True),
    "expedited": ("FIELD_EXPEDITE_REQUESTED", True),
}
_DISTINCTIVE_EQUIP_KW = frozenset(
    {
        "CHILLER",
        "SWITCHBOARD",
        "GENERATOR",
        "PANELBOARD",
        "TRANSFORMER",
        "BOILER",
        "DUCTWORK",
        "HANGERS",
        "HANGER",
        "PUMP",
        "TRANE",
        "CATERPILLAR",
        "SIEMENS",
        "EATON",
        "GRUNDFOS",
        "CGAM",
        "QED",
    }
)
_TITLE_STOPWORDS = frozenset(
    {
        "LEVEL",
        "ROOM",
        "AREA",
        "NORTH",
        "SOUTH",
        "EAST",
        "WEST",
        "AND",
        "THE",
        "FOR",
        "WITH",
        "SET",
        "PAD",
        "PANEL",
        "PANELBOARDS",
        "WORK",
        "CHECK",
        "STATUS",
        "UPDATE",
    }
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


def _find_disjoint_po_candidates(
    upper: str,
    seg_po_hits: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Return PO hits joined by an explicit 'or / vs / versus' disjunction within a sentence."""
    if len(seg_po_hits) < 2:
        return []

    disjoint_by_id: dict[str, dict[str, Any]] = {}
    for sentence in re.split(r"(?<!\bVS)\.|[!?;\n]+", upper):
        if not _DISJUNCTION_RE.search(sentence):
            continue
        mentions: list[tuple[int, int, dict[str, Any]]] = []
        for po in seg_po_hits:
            tokens = [str(po["asset_tag"]).upper(), str(po.get("sku", "")).upper()]
            serial = str(po.get("serial", "")).upper()
            if serial and serial != "SN-TBD":
                tokens.append(serial)
            for tok in dict.fromkeys(t for t in tokens if t):
                for m in re.finditer(rf"(?<![A-Z0-9]){re.escape(tok)}(?![A-Z0-9])", sentence):
                    mentions.append((m.start(), m.end(), po))
        if len(mentions) < 2:
            continue
        mentions.sort(key=lambda item: (item[0], item[1]))
        for idx in range(len(mentions) - 1):
            _, end_a, po_a = mentions[idx]
            start_b, _, po_b = mentions[idx + 1]
            if str(po_a["id"]) == str(po_b["id"]) or start_b < end_a:
                continue
            if _DISJUNCTION_RE.search(sentence[end_a:start_b]):
                disjoint_by_id[str(po_a["id"])] = po_a
                disjoint_by_id[str(po_b["id"])] = po_b
                back = idx
                while back > 0:
                    _, prev_end, prev_po = mentions[back - 1]
                    cur_start, _, _ = mentions[back]
                    if re.fullmatch(r"\s*,\s*", sentence[prev_end:cur_start]):
                        disjoint_by_id[str(prev_po["id"])] = prev_po
                        back -= 1
                    else:
                        break
    return list(disjoint_by_id.values())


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
        proj_ok = store.project_exists(project_id)
        is_local_wav = proj_ok and observation.mode == "local" and observation.source_label.lower().endswith(".wav")
        reason = (
            "Audio recording received, but no clear equipment tags or spoken words were detected. "
            "Type/paste your site-walk note below, or enable hybrid mode with GEMINI_API_KEY."
            if is_local_wav
            else "Project missing or no audio segments extracted."
        )
        summary = (
            f"Audio '{observation.source_label}' received, but no clear equipment or schedule details were heard. "
            "Type/paste your note below, or enable hybrid mode (GEMINI_API_KEY)."
            if is_local_wav
            else "No actionable construction entities detected in audio."
        )
        return SiteLensResponse(
            request_id=request_id,
            tool="process_site_walk_audio",
            project_id=project_id,
            status="NEEDS_HUMAN_REVIEW" if is_local_wav else "NO_MATCH",
            verdict="NO_SYSTEM_ENTITIES_FOUND",
            confidence=0.2,
            needs_human_review=True,
            handoff_reason=reason,
            summary=summary,
            citations=[
                Citation(
                    source_type="audio_segment",
                    doc_id=observation.source_label,
                    ref=(
                        "Audio processed — no clear speech or machine tags detected"
                        if is_local_wav
                        else "Empty or unrecognized audio transcript"
                    ),
                )
            ],
            recommended_actions=(
                [
                    RecommendedAction(
                        action="PROVIDE_TRANSCRIPT_OR_HYBRID_MODE",
                        target=observation.source_label,
                        requires_approval=False,
                        detail="Type or paste a quick site-walk note below, or enable cloud transcription if needed.",
                    )
                ]
                if is_local_wav
                else []
            ),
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
    zones = store.get_zones(project_id)
    zone_by_id = {str(z["zone_id"]): z for z in zones}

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

        # Direct boundary-safe tag/SKU/serial or activity ID/title mentions
        seg_po_hits = [
            r
            for r in po_lines
            if _has_token(str(r["asset_tag"]).upper(), upper)
            or _has_token(str(r.get("sku", "")).upper(), upper)
            or (
                str(r.get("serial", "")).upper() != "SN-TBD"
                and _has_token(str(r.get("serial", "")).upper(), upper)
            )
        ]
        seg_act_hits = [a for a in activities if _has_token(str(a["activity_id"]).upper(), upper)]
        seen_act_ids = {str(a["activity_id"]) for a in seg_act_hits}
        for act in activities:
            aid = str(act["activity_id"])
            if aid in seen_act_ids:
                continue
            title_upper = str(act.get("title", "")).upper()
            title_tokens = {
                tok for tok in re.findall(r"[A-Z0-9-]{3,}", title_upper) if tok not in _TITLE_STOPWORDS
            }
            matched_title_tokens = [tok for tok in title_tokens if _has_token(tok, upper)]
            if (len(title_upper) >= 8 and title_upper in upper) or len(matched_title_tokens) >= 2:
                seg_act_hits.append(act)
                seen_act_ids.add(aid)

        # Spoken zone names & room numbers
        seg_zone_id = resolve_zone_id(zones, text)
        if seg_zone_id is None:
            room_m = re.search(r"\bROOM\s+([A-Z0-9-]{2,10})\b", upper)
            if room_m:
                room_tok = room_m.group(1)
                room_matches = [
                    z
                    for z in zones
                    if _has_token(room_tok, str(z.get("name", "")).upper())
                    or _has_token(room_tok, str(z["zone_id"]).upper())
                ]
                if len(room_matches) == 1:
                    seg_zone_id = str(room_matches[0]["zone_id"])
        if seg_zone_id is not None and seg_zone_id in zone_by_id:
            z_obj = zone_by_id[seg_zone_id]
            matched_entities.append(
                {
                    "entity_type": "zone",
                    "zone_id": seg_zone_id,
                    "zone_name": z_obj["name"],
                    "timestamp": ts_ref,
                }
            )
            citations.append(
                Citation(
                    source_type="drawing",
                    doc_id=str(z_obj["sheet"]),
                    ref=f"{z_obj['zone_id']} ({z_obj['name']}, Grid {z_obj['grid']}) at {ts_ref}",
                    url_or_path=str(z_obj["svg_file"]),
                )
            )

        slip_m = _DAY_SLIP_RE.search(text)
        early_m = _DAY_EARLY_RE.search(text)
        slip_token = next((g for g in slip_m.groups() if g), "0") if slip_m else "0"
        slip_days = _parse_day_count(slip_token)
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

        disjoint_po_hits = _find_disjoint_po_candidates(upper, seg_po_hits)
        disjoint_po_ids = {str(p["id"]) for p in disjoint_po_hits}
        confirmed_po_hits = [p for p in seg_po_hits if str(p["id"]) not in disjoint_po_ids]

        for po in confirmed_po_hits:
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

        # Dynamic ambiguity detection: explicit spoken disjunction ("TAG1 or TAG2"),
        # unresolved Schneider Level 2 panel reference, or equipment keyword matching.
        candidate_group: list[dict[str, Any]] = list(disjoint_po_hits)
        if not candidate_group and "SCHNEIDER" in upper and ("PANEL" in upper or "LEVEL 2" in upper):
            for sent in re.split(r"(?<!\bVS)\.|[!?;\n]+", upper):
                if "SCHNEIDER" not in sent or ("PANEL" not in sent and "LEVEL 2" not in sent):
                    continue
                sent_has_po = any(
                    _has_token(str(r["asset_tag"]).upper(), sent)
                    or _has_token(str(r.get("sku", "")).upper(), sent)
                    for r in seg_po_hits
                )
                if not sent_has_po:
                    candidate_group = [
                        r
                        for r in po_lines
                        if "SCHNEIDER" in str(r["vendor"]).upper()
                        and "PANEL" in str(r["model"]).upper()
                        and "L2" in str(r["expected_zone_id"]).upper()
                    ]
                    break

        if not seg_po_hits and not candidate_group:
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
                "EAST",
                "WEST",
                "SYSTEM",
                "EQUIPMENT",
                "STATUS",
                "UPDATE",
                "DELAY",
                "TODAY",
                "TOMORROW",
                "EARLY",
                "LATE",
                "HERE",
                "THERE",
                "WITH",
                "FROM",
                "THAT",
                "THIS",
                "WILL",
                "BEEN",
                "HAVE",
                "WERE",
                "READY",
                "AHEAD",
                "SCHEDULE",
                "DAYS",
                "WEEK",
                "NOTE",
                "HOLD",
                "APPROVED",
                "DECIDED",
                "REROUTE",
                "REROUTED",
                "RELOCATE",
                "RELOCATED",
                "EXPEDITE",
                "EXPEDITED",
                "NEED",
                "NEEDS",
                "NEEDED",
                "ABOUT",
                "INTO",
                "ONTO",
                "BEFORE",
                "AFTER",
                "WAIT",
                "SITE",
                "WALK",
                "WORK",
                "CREW",
                "TEAM",
            }
            words = {w for w in re.findall(r"[A-Z0-9-]{4,}", upper) if w not in stop_words}
            if words:
                vendor_or_desc = [
                    r
                    for r in po_lines
                    if any(
                        w in str(r.get("vendor", "")).upper()
                        or w in str(r.get("model", "")).upper()
                        or w in str(r.get("description", "")).upper()
                        for w in words
                    )
                ]
                if len(vendor_or_desc) >= 2:
                    candidate_group = vendor_or_desc
                elif len(vendor_or_desc) == 1:
                    only_po = vendor_or_desc[0]
                    po_haystack = (
                        f"{only_po.get('vendor', '')} {only_po.get('model', '')} "
                        f"{only_po.get('description', '')}"
                    ).upper()
                    matched_kw = [w for w in words if w in po_haystack]
                    if len(matched_kw) >= 2 or any(w in _DISTINCTIVE_EQUIP_KW for w in matched_kw):
                        seg_po_hits.append(only_po)
                        confirmed_po_hits.append(only_po)
                        citations.append(
                            Citation(
                                source_type="purchase_order",
                                doc_id=str(only_po["po_id"]),
                                ref=f"Line {only_po['line_number']} ({only_po['asset_tag']})",
                            )
                        )
                        matched_entities.append(
                            {
                                "entity_type": "po_line",
                                "id": only_po["id"],
                                "asset_tag": only_po["asset_tag"],
                                "po_id": only_po["po_id"],
                                "timestamp": ts_ref,
                                "note": text,
                            }
                        )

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

        # Extract explicit field decisions / commitments
        seen_decisions: set[str] = set()
        for dec_m in _DECISION_RE.finditer(text):
            kw = dec_m.group(1).lower()
            action_name, req_approval = _DECISION_ACTION_MAP[kw]
            if action_name in seen_decisions:
                continue
            seen_decisions.add(action_name)
            dec_target = (
                str(confirmed_po_hits[0]["asset_tag"])
                if confirmed_po_hits
                else (
                    str(seg_act_hits[0]["activity_id"])
                    if seg_act_hits
                    else (seg_zone_id or observation.source_label)
                )
            )
            matched_entities.append(
                {
                    "entity_type": "field_decision",
                    "decision_keyword": kw,
                    "target": dec_target,
                    "speaker": seg_speaker_clean.clean_text,
                    "timestamp": ts_ref,
                    "statement": text,
                }
            )
            actions.append(
                RecommendedAction(
                    action=action_name,
                    target=dec_target,
                    requires_approval=req_approval,
                    detail=f"{ts_ref} ({seg_speaker_clean.clean_text}): {text}",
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
            f"1 ambiguous reference ({candidate_tags}) for human choice."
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
