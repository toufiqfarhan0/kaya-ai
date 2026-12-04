"""Deterministic zero-hallucination multi-key entity linker over SQLite records."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


def _damerau_levenshtein(a: str, b: str) -> int:
    """Compute exact Damerau-Levenshtein edit distance for short serial/tag strings."""
    la, lb = len(a), len(b)
    if a == b:
        return 0
    if la == 0:
        return lb
    if lb == 0:
        return la
    d: list[list[int]] = [[0] * (lb + 1) for _ in range(la + 1)]
    for i in range(la + 1):
        d[i][0] = i
    for j in range(lb + 1):
        d[0][j] = j
    for i in range(1, la + 1):
        for j in range(1, lb + 1):
            cost = 0 if a[i - 1] == b[j - 1] else 1
            d[i][j] = min(
                d[i - 1][j] + 1,
                d[i][j - 1] + 1,
                d[i - 1][j - 1] + cost,
            )
            if i > 1 and j > 1 and a[i - 1] == b[j - 2] and a[i - 2] == b[j - 1]:
                d[i][j] = min(d[i][j], d[i - 2][j - 2] + cost)
    return d[la][lb]


@dataclass(frozen=True)
class LinkCandidate:
    """A matched PO line candidate backed strictly by a SQLite row."""

    po_line: dict[str, Any]
    score: float
    match_reason: str


def _norm(value: str | None) -> str:
    if not value:
        return ""
    return "".join(ch for ch in value.upper().strip() if ch.isalnum() or ch == "-")


def link_equipment_candidates(
    po_lines: list[dict[str, Any]],
    *,
    serial: str | None = None,
    asset_tag: str | None = None,
    model: str | None = None,
    sku: str | None = None,
    ocr_quality: float = 1.0,
) -> list[LinkCandidate]:
    """Deterministically link observed equipment attributes to real SQLite PO lines.

    Never fabricates IDs. Returns ranked candidates with calibrated scores.
    """
    n_serial = _norm(serial)
    n_tag = _norm(asset_tag)
    n_model = _norm(model)
    n_sku = _norm(sku)

    exact_matches: list[LinkCandidate] = []
    strong_fuzzy: list[LinkCandidate] = []
    fuzzy_matches: list[LinkCandidate] = []

    for row in po_lines:
        r_serial = _norm(str(row.get("serial", "")))
        r_tag = _norm(str(row.get("asset_tag", "")))
        r_model = _norm(str(row.get("model", "")))
        r_sku = _norm(str(row.get("sku", "")))

        if n_serial and r_serial and n_serial == r_serial:
            score = 0.98 * ocr_quality
            exact_matches.append(LinkCandidate(row, round(score, 4), "EXACT_SERIAL"))
            continue

        if n_tag and r_tag and n_tag == r_tag:
            score = 0.95 * ocr_quality
            exact_matches.append(LinkCandidate(row, round(score, 4), "EXACT_ASSET_TAG"))
            continue

        if n_sku and r_sku and n_sku == r_sku:
            score = 0.92 * ocr_quality
            exact_matches.append(LinkCandidate(row, round(score, 4), "EXACT_SKU"))
            continue

        # Edit-distance 1 on serial allowed ONLY when model or tag also points to this item
        if (
            n_serial
            and r_serial
            and len(n_serial) >= 6
            and _damerau_levenshtein(n_serial, r_serial) == 1
            and ((n_tag and n_tag == r_tag) or (n_model and n_model in r_model))
        ):
            score = 0.84 * ocr_quality
            strong_fuzzy.append(LinkCandidate(row, round(score, 4), "SERIAL_FUZZY_1_WITH_MODEL"))
            continue

        # Model-only match cannot safely disambiguate identical units (e.g., LP-2A vs LP-2B)
        if n_model and len(n_model) >= 5 and (n_model in r_model or r_model in n_model):
            score = 0.70 * ocr_quality
            fuzzy_matches.append(LinkCandidate(row, round(score, 4), "MODEL_ONLY_MATCH"))

    if exact_matches:
        serial_hits = [c for c in exact_matches if c.match_reason == "EXACT_SERIAL"]
        if len(serial_hits) == 1:
            return serial_hits
        exact_matches.sort(key=lambda c: c.score, reverse=True)
        return exact_matches

    if strong_fuzzy:
        strong_fuzzy.sort(key=lambda c: c.score, reverse=True)
        return strong_fuzzy

    fuzzy_matches.sort(key=lambda c: c.score, reverse=True)
    return fuzzy_matches
