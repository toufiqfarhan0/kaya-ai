"""Privacy sanitizer: blurs faces and scrubs personal names/contacts to role IDs."""

from __future__ import annotations

import io
import logging
import re
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

logger = logging.getLogger("sitelens.privacy")
Image.MAX_IMAGE_PIXELS = 40_000_000  # Guard against decompression-bomb images
_MAX_SANITIZE_DIM = 1600
_ALLOWED_IMAGE_FORMATS = {"PNG", "JPEG", "WEBP", "MPO"}
_CASCADE_LOCK = threading.Lock()
_CACHED_CASCADES: list[Any] | None = None

_SYNTHETIC_ACTOR_RE = re.compile(
    r"^(?:SUPT|DRIVER|PM|INSPECTOR|ENG|TECH|CLERK|OP|USER|ACTOR|ELEC-LEAD|MECH-LEAD|RIG-LEAD|FOREMAN|SITE-LEAD)-[A-Z0-9_-]{1,24}$"
)
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(
    r"\+\d{1,3}[\s.-]?(?:\(\d{2,5}\)|\d{2,5})(?:[\s.-]?\d{2,5}){1,3}\b"
    r"|(?:\(\d{3}\)|\b\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b"
    r"|\b\d{10}\b"
)
_NAMED_ROLE_RE = re.compile(
    r"\b(?i:driver|superintendent|foreman|engineer|inspector|project\s+manager|supervisor|manager|clerk|lead|technician|tech|operator|coordinator|pm|dr\.?|mr\.?|ms\.?|mrs\.?)"
    r"\s+(?-i:[A-Z][a-z'\-]{1,20}|[A-Z]{2,20})(?:\s+(?-i:[A-Z][a-z'\-]{1,20}|[A-Z]{2,20})){0,2}\b"
)
_CONTEXT_PERSON_RE = re.compile(
    r"\b(?i:call|contact|ask|tell|from|with|by|assign|notify)\s+(?-i:[A-Z][a-z'\-]{1,20}\s+[A-Z][a-z'\-]{1,20})\b"
    r"|\b(?-i:[A-Z][a-z'\-]{1,20}\s+[A-Z][a-z'\-]{1,20})\s+(?i:said|reported|noted|called|confirmed|signed|emailed|texted|arrived|checked|verified|inspected)\b"
)
_STANDALONE_NAME_RE = re.compile(r"\b([A-Z][a-z'\-]{2,18})\s+([A-Z][a-z'\-]{2,18})\b")
_DOMAIN_CAPITALIZED_WORDS = frozenset(
    {
        "trane", "schneider", "square", "caterpillar", "cat", "siemens", "eaton", "abb", "carrier",
        "york", "kohler", "cummins", "vertiv", "liebert", "grundfos", "edwards", "zenith", "atlas",
        "copco", "asco", "resibloc", "project", "horizon", "substation", "bayview", "meridian",
        "aero", "aurora", "semi", "sahyadri", "medical", "tower", "concourse", "terminal",
        "cleanroom", "surgical", "hospital", "plant", "room", "zone", "wing", "core", "roof",
        "cooling", "deck", "switchroom", "commercial", "penthouse", "north", "south", "east",
        "west", "level", "floor", "gate", "receiving", "yard", "pad", "electrical", "mechanical",
        "lighting", "panel", "panels", "panelboard", "panelboards", "aux", "auxiliary", "main",
        "chiller", "chillers", "switchboard", "switchboards", "generator", "generators",
        "standby", "pump", "pumps", "ductwork", "ducts", "hangers", "hanger", "seismic",
        "spring", "isolators", "isolator", "neutral", "copper", "lug", "lugs", "kit", "kits",
        "termination", "terminations", "breaker", "breakers", "feeder", "feeders", "transformer",
        "transformers", "scrubber", "scrubbers", "commissioning", "delivery", "deliveries",
        "drawing", "drawings", "sheet", "grid", "submittal", "bill", "lading", "magnetic",
        "bearing", "water", "cooled", "voltage", "serial", "model", "status", "critical", "hold",
        "warehouse", "rack", "heavy", "bay", "staging", "approved", "noted", "packing", "slip",
        "line", "items", "unit", "units", "area", "crane", "vacuum", "exhaust", "hall", "wet",
        "bulk", "gas", "nitrogen", "diesel", "emergency", "transfer", "life", "safety",
        "power", "battery", "cabinet",
    }
)


@dataclass(frozen=True)
class ImageSanitizationResult:
    """Result of sanitizing an uploaded site image."""

    sanitized_bytes: bytes
    faces_blurred: int
    plates_blurred: int


@dataclass(frozen=True)
class TextSanitizationResult:
    """Result of scrubbing personal identifiers from text/transcripts."""

    clean_text: str
    pii_redacted: bool
    synthetic_actor_id: str


def _blur_region(img_bgr: np.ndarray, x: int, y: int, w: int, h: int) -> None:
    roi = img_bgr[max(0, y) : y + h, max(0, x) : x + w]
    if roi.size == 0:
        return
    k = max(15, (min(w, h) // 3) | 1)
    img_bgr[max(0, y) : y + h, max(0, x) : x + w] = cv2.GaussianBlur(roi, (k, k), 0)


def _load_cascades() -> list[Any]:
    """Load and cache OpenCV frontal and profile face Haar cascades safely."""
    global _CACHED_CASCADES
    with _CASCADE_LOCK:
        if _CACHED_CASCADES is not None:
            return _CACHED_CASCADES
        loaded: list[Any] = []
        data_mod = getattr(cv2, "data", None)
        cascade_dir = getattr(data_mod, "haarcascades", "") if data_mod is not None else ""
        classifier_cls = getattr(cv2, "CascadeClassifier", None)
        if cascade_dir and classifier_cls is not None:
            for xml_name in ("haarcascade_frontalface_default.xml", "haarcascade_profileface.xml"):
                xml_path = Path(cascade_dir) / xml_name
                if xml_path.is_file():
                    cas = classifier_cls(str(xml_path))
                    if not cas.empty():
                        loaded.append(cas)
        if not loaded:
            logger.warning("OpenCV Haar cascades unavailable; face detection could not initialize.")
        _CACHED_CASCADES = loaded
        return _CACHED_CASCADES


def warmup_privacy_cascades() -> bool:
    """Pre-load Haar face cascades during application startup."""
    return len(_load_cascades()) > 0


def sanitize_image_bytes(raw_bytes: bytes) -> ImageSanitizationResult:
    """Detect and blur human faces before storing or sending image bytes to a VLM."""
    if not raw_bytes:
        raise ValueError("Empty image upload; select a non-empty PNG or JPEG capture.")
    try:
        opened = Image.open(io.BytesIO(raw_bytes))
        fmt = (opened.format or "").upper()
        if fmt not in _ALLOWED_IMAGE_FORMATS:
            raise ValueError("Unsupported image format; upload a valid PNG, JPEG, or WebP photo.")
        pil_img = ImageOps.exif_transpose(opened).convert("RGB")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ValueError("Unsupported or corrupted image file; upload a valid PNG, JPEG, or WebP photo.") from exc

    if max(pil_img.size) > _MAX_SANITIZE_DIM:
        resampling = getattr(Image, "Resampling", Image).LANCZOS
        pil_img.thumbnail((_MAX_SANITIZE_DIM, _MAX_SANITIZE_DIM), resampling)

    arr = np.array(pil_img)
    bgr = cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)

    faces_blurred = 0
    plates_blurred = 0

    cascades = _load_cascades()
    if cascades:
        gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
        seen_boxes: list[tuple[int, int, int, int]] = []
        with _CASCADE_LOCK:
            for cascade in cascades:
                detected = cascade.detectMultiScale(gray, scaleFactor=1.15, minNeighbors=5, minSize=(28, 28))
                for x, y, w, h in detected:
                    box = (int(x), int(y), int(w), int(h))
                    # Avoid double-counting same region across frontal/profile passes
                    overlap = any(
                        abs(box[0] - sx) < max(box[2], sw) // 2 and abs(box[1] - sy) < max(box[3], sh) // 2
                        for sx, sy, sw, sh in seen_boxes
                    )
                    if not overlap:
                        seen_boxes.append(box)
                        _blur_region(bgr, *box)
                        faces_blurred += 1

    ok, encoded = cv2.imencode(".png", bgr)
    if not ok:
        buf = io.BytesIO()
        pil_img.save(buf, format="PNG")
        return ImageSanitizationResult(buf.getvalue(), faces_blurred, plates_blurred)

    return ImageSanitizationResult(bytes(encoded.tobytes()), faces_blurred, plates_blurred)


def scrub_pii_text(text: str, default_role: str = "SUPT-01") -> TextSanitizationResult:
    """Replace emails, phone numbers, and named worker references with synthetic role IDs."""
    redacted = False
    out = text

    if _EMAIL_RE.search(out):
        out = _EMAIL_RE.sub("[REDACTED-EMAIL]", out)
        redacted = True

    if _PHONE_RE.search(out):
        out = _PHONE_RE.sub("[REDACTED-PHONE]", out)
        redacted = True

    def _role_repl(match: re.Match[str]) -> str:
        nonlocal redacted
        redacted = True
        lower = match.group(0).lower()
        if "driver" in lower:
            return "DRIVER-ANON"
        return default_role

    out = _NAMED_ROLE_RE.sub(_role_repl, out)

    def _ctx_repl(match: re.Match[str]) -> str:
        nonlocal redacted
        redacted = True
        phrase = match.group(0)
        head, _tail = phrase.split(" ", 1)
        if head.lower() in {"call", "contact", "ask", "tell", "from", "with", "by", "assign", "notify"}:
            return f"{head} {default_role}"
        verb = phrase.rsplit(" ", 1)[-1]
        if verb.lower() in {
            "said", "reported", "noted", "called", "confirmed", "signed",
            "emailed", "texted", "arrived", "checked", "verified", "inspected",
        }:
            return f"{default_role} {verb}"
        return default_role

    out = _CONTEXT_PERSON_RE.sub(_ctx_repl, out)

    def _standalone_repl(match: re.Match[str]) -> str:
        nonlocal redacted
        w1, w2 = match.group(1), match.group(2)
        if w1.lower() in _DOMAIN_CAPITALIZED_WORDS and w2.lower() in _DOMAIN_CAPITALIZED_WORDS:
            return match.group(0)
        redacted = True
        return default_role

    out = _STANDALONE_NAME_RE.sub(_standalone_repl, out)
    return TextSanitizationResult(
        clean_text=out,
        pii_redacted=redacted,
        synthetic_actor_id=default_role,
    )


def sanitize_actor_id(actor_raw: str, default_role: str = "SUPT-01") -> TextSanitizationResult:
    """Ensure caller-supplied actor/speaker/reviewer fields resolve strictly to a synthetic ID."""
    trimmed = actor_raw.strip()
    if _SYNTHETIC_ACTOR_RE.match(trimmed):
        return TextSanitizationResult(
            clean_text=trimmed,
            pii_redacted=False,
            synthetic_actor_id=trimmed,
        )
    scrubbed = scrub_pii_text(trimmed, default_role=default_role)
    if scrubbed.pii_redacted or not trimmed:
        return TextSanitizationResult(
            clean_text=default_role if scrubbed.clean_text == trimmed else scrubbed.clean_text,
            pii_redacted=True,
            synthetic_actor_id=default_role,
        )
    # Any arbitrary non-synthetic identifier (e.g. "Rajesh Patel") becomes a synthetic role ID
    return TextSanitizationResult(
        clean_text=default_role,
        pii_redacted=True,
        synthetic_actor_id=default_role,
    )
