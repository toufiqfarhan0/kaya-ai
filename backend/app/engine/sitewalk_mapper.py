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
