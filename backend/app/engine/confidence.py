"""Confidence calibration, escalation gate, and SHA-256 evidence hashing."""

from __future__ import annotations

import hashlib
import json
from typing import Any

from app.config import CONFIDENCE_HANDOFF_THRESHOLD


def clamp_confidence(score: float) -> float:
    """Clamp confidence cleanly into [0.0, 1.0]."""
    return round(max(0.0, min(1.0, score)), 4)


def should_escalate_to_human(
    confidence: float,
    candidate_count: int,
    threshold: float = CONFIDENCE_HANDOFF_THRESHOLD,
) -> bool:
    """True when uncertainty or multi-candidate ambiguity prohibits auto-selection."""
    return confidence < threshold or candidate_count > 1


def compute_evidence_hash(payload: dict[str, Any]) -> str:
    """Produce deterministic SHA-256 hash over canonical sorted JSON evidence."""
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str)
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    return f"sha256:{digest}"
