"""Dual-stage Vision + RapidOCR extractor with privacy sanitization first."""

from __future__ import annotations

import base64
import binascii
import io
import json
import logging
import re
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image
from rapidocr_onnxruntime import RapidOCR

from app.config import MAX_IMAGE_BYTES, Settings, resolve_safe_fixture_path
from app.engine.delivery_reconciler import DeliveredSlipLine, DeliveryObservation
from app.engine.spatial_checker import EquipmentObservation
from app.privacy.sanitizer import sanitize_image_bytes

logger = logging.getLogger("sitelens.vision")
_OCR_INSTANCE: RapidOCR | None = None

_TAG_RE = re.compile(
    r"\b(?!PO-\d|SUB-\d|ACT-\d|REV-\d|ISO-\d|UL-\d|SN-\d)"
    r"(CH-\d+[A-Z]?|GEN-\d+|SWB-[A-Z0-9]+|LP-\d+[A-Z]?|PMP-\d+|LUG-KIT-\d+A?|HGR-[A-Z0-9-]+|[A-Z]{2,8}-\d{1,4}[A-Z]?)\b",
    re.I,
)
_SERIAL_RE = re.compile(r"(?:SERIAL\s*NO|SERIAL|S\s*/\s*N)\s*[:#]?\s*([A-Z0-9]{6,16})", re.I)
_MODEL_RE = re.compile(r"(?:MODEL)\s*[:#]?\s*([A-Z0-9\- ]{4,36})", re.I)
_VOLT_RE = re.compile(
    r"\b(480/277\s*V|480\s*V|415\s*V|400\s*V|380\s*V|277\s*V|240\s*V|230\s*V|208\s*V|120\s*V|600\s*V)\b",
    re.I,
)
_PO_RE = re.compile(r"(PO-(?:[A-Z]{2,6}-\d{1,6}|\d{3,6}))(?=\D|$)", re.I)
_SKU_RE = re.compile(r"\b([A-Z]{2,5}-[A-Z0-9]{2,8}(?:-[A-Z0-9]{1,8})?)\b")
_ZONE_RE = re.compile(
    r"(L[234]-[A-Z0-9-]+|YARD-PAD-\d+|GATE-B-RECEIVING|WH-RACK-B\d+|ROOM\s*\d{3}|NORTH\s*PAD)",
    re.I,
)


def _as_clean_str(val: Any) -> str | None:
    if isinstance(val, str):
        cleaned = val.strip()
        return cleaned or None
    return None


def _get_ocr() -> RapidOCR:
    global _OCR_INSTANCE
    if _OCR_INSTANCE is None:
        _OCR_INSTANCE = RapidOCR()
    return _OCR_INSTANCE


def load_input_bytes(
    path_or_b64: str,
    max_bytes: int = MAX_IMAGE_BYTES,
    fixtures_root: Path | None = None,
) -> tuple[bytes, str]:
    """Load bytes safely from an allowlisted fixture path or base64 payload within size caps."""
    stripped = path_or_b64.strip()
    is_data_uri = stripped.startswith("data:") and "," in stripped
    if is_data_uri:
        stripped = stripped.split(",", 1)[1].strip()

    if fixtures_root is not None and not is_data_uri:
        safe_path = resolve_safe_fixture_path(stripped, fixtures_root)
        if safe_path is not None:
            data = safe_path.read_bytes()
            if len(data) > max_bytes:
                raise ValueError(f"Input file exceeds {max_bytes} bytes limit")
            return data, safe_path.name

    try:
        decoded = base64.b64decode(stripped, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise FileNotFoundError(f"Input path does not exist and is not valid base64: {exc}") from exc
    if len(decoded) > max_bytes:
        raise ValueError(f"Base64 payload exceeds {max_bytes} bytes limit")
    return decoded, "uploaded_capture.png"


def _run_rapidocr(image_bytes: bytes) -> tuple[list[str], list[str], float]:
    """Run RapidOCR on sanitized PNG bytes -> (texts, bbox_citations, mean_score)."""
    pil_img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    arr = np.array(pil_img)
    result, _ = _get_ocr()(arr)
    if not result:
        return [], [], 0.0

    texts: list[str] = []
    bboxes: list[str] = []
    scores: list[float] = []

    for item in result:
        box, txt, conf = item[0], str(item[1]).strip(), float(item[2])
        if not txt:
