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


_OCR_CONFUSABLE_TRANS = str.maketrans({"O": "0", "Q": "0", "I": "1", "L": "1", "S": "5", "B": "8"})
_OCR_CONFUSABLE_PENALTY = 0.04


@dataclass(frozen=True)
class LinkCandidate:
    """A matched PO line candidate backed strictly by a SQLite row."""

    po_line: dict[str, Any]
    score: float
    match_reason: str
    confusable_detail: str | None = None


def _norm(value: str | None) -> str:
    if not value:
        return ""
    return "".join(ch for ch in value.upper().strip() if ch.isalnum() or ch == "-")


def _ocr_canon(value: str | None) -> str:
    """Canonicalize common stamped-plate OCR confusables (0/O, 1/I/L, 5/S, 8/B)."""
    return _norm(value).translate(_OCR_CONFUSABLE_TRANS)


def serials_ocr_equivalent(observed: str | None, expected: str | None) -> bool:
    """True when serials match after OCR-confusable canonicalization (min 5 chars)."""
    canon_obs = _ocr_canon(observed)
    canon_exp = _ocr_canon(expected)
    return len(canon_obs) >= 5 and len(canon_exp) >= 5 and canon_obs == canon_exp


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

    c_serial = _ocr_canon(serial)
    c_tag = _ocr_canon(asset_tag)
    c_sku = _ocr_canon(sku)

    exact_matches: list[LinkCandidate] = []
    confusable_matches: list[LinkCandidate] = []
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

        rc_serial = _ocr_canon(r_serial)
        rc_tag = _ocr_canon(r_tag)
        rc_sku = _ocr_canon(r_sku)

        if len(c_serial) >= 5 and rc_serial != "SN-TBD" and c_serial == rc_serial:
            score = max(0.0, (0.98 * ocr_quality) - _OCR_CONFUSABLE_PENALTY)
            confusable_matches.append(
                LinkCandidate(row, round(score, 4), "OCR_CONFUSABLE_SERIAL", f"{n_serial} -> {r_serial}")
            )
            continue

        if len(c_tag) >= 4 and rc_tag and c_tag == rc_tag:
            score = max(0.0, (0.95 * ocr_quality) - _OCR_CONFUSABLE_PENALTY)
            confusable_matches.append(
                LinkCandidate(row, round(score, 4), "OCR_CONFUSABLE_TAG", f"{n_tag} -> {r_tag}")
            )
            continue

        if len(c_sku) >= 6 and rc_sku and c_sku == rc_sku:
            score = max(0.0, (0.92 * ocr_quality) - _OCR_CONFUSABLE_PENALTY)
            confusable_matches.append(
                LinkCandidate(row, round(score, 4), "OCR_CONFUSABLE_SKU", f"{n_sku} -> {r_sku}")
            )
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

    if confusable_matches:
        conf_serial_hits = [c for c in confusable_matches if c.match_reason == "OCR_CONFUSABLE_SERIAL"]
        if len(conf_serial_hits) == 1:
            return conf_serial_hits
        confusable_matches.sort(key=lambda c: c.score, reverse=True)
        return confusable_matches

    if strong_fuzzy:
        strong_fuzzy.sort(key=lambda c: c.score, reverse=True)
        return strong_fuzzy

    fuzzy_matches.sort(key=lambda c: c.score, reverse=True)
    return fuzzy_matches
