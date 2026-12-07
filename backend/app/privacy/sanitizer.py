"""Privacy sanitizer: blurs faces and scrubs personal names/contacts to role IDs."""

from __future__ import annotations

import io
import logging
import os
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
_YUNET_LOCK = threading.Lock()
_YUNET_MODEL_PATH = Path(__file__).resolve().parent / "models" / "face_detection_yunet_2023mar.onnx"
_CACHED_YUNET: Any | None = None
_YUNET_UNAVAILABLE = False
_NER_LOCK = threading.Lock()
_CACHED_NLP: Any | None = None
_NER_UNAVAILABLE = False

_SYNTHETIC_ACTOR_RE = re.compile(
    r"^(?:SUPT|DRIVER|PM|INSPECTOR|ENG|TECH|CLERK|OP|USER|ACTOR|ELEC-LEAD|MECH-LEAD|RIG-LEAD|FOREMAN|SITE-LEAD)-(?:\d{1,4}|ANON)$"
)
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(
    r"\+\d{1,3}[\s.-]?(?:\(\d{2,5}\)|\d{2,5})(?:[\s.-]?\d{2,5}){1,3}\b"
    r"|(?:\(\d{3}\)|(?<![A-Za-z0-9-])\d{3})[\s.-]?\d{3}[\s.-]?\d{4}(?![A-Za-z0-9-])"
    r"|(?<![A-Za-z0-9-])(?!20\d{2}[\s.-])\d{3}[\s.-]\d{2,3}[\s.-]\d{4}(?![A-Za-z0-9-])"
    r"|(?<![A-Za-z0-9-])\d{10}(?![A-Za-z0-9-])"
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
        "drawing", "drawings", "sheet", "grid", "submittal", "lading", "magnetic",
        "bearing", "water", "cooled", "voltage", "serial", "model", "status", "critical", "hold",
        "warehouse", "rack", "heavy", "bay", "staging", "approved", "noted", "packing", "slip",
        "line", "items", "unit", "units", "area", "crane", "vacuum", "exhaust", "hall", "wet",
        "bulk", "gas", "nitrogen", "diesel", "emergency", "transfer", "life", "safety",
        "power", "battery", "cabinet", "amber", "kaya", "sitelens", "concrete", "steel", "conduit",
        "driver", "superintendent", "foreman", "engineer", "inspector", "manager", "supervisor",
        "operator", "technician", "clerk", "contractor",
        "electric", "grids", "india", "chilled", "switch", "purchase", "order", "dry",
        "verify", "inspect", "install", "locate", "check", "confirm", "deliver",
        "received", "ordered", "expected", "specified", "observed", "submit",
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


def _load_yunet() -> Any | None:
    """Load OpenCV Zoo YuNet ONNX face detector lazily for superior angled/low-light recall."""
    global _CACHED_YUNET, _YUNET_UNAVAILABLE
    if _YUNET_UNAVAILABLE:
        return None
    if _CACHED_YUNET is not None:
        return _CACHED_YUNET
    with _YUNET_LOCK:
        if _YUNET_UNAVAILABLE:
            return None
        if _CACHED_YUNET is not None:
            return _CACHED_YUNET
        factory = getattr(cv2, "FaceDetectorYN", None)
        if factory is None or not _YUNET_MODEL_PATH.is_file():
            _YUNET_UNAVAILABLE = True
            return None
        try:
            _CACHED_YUNET = factory.create(
                str(_YUNET_MODEL_PATH),
                "",
                (320, 320),
                score_threshold=0.62,
                nms_threshold=0.3,
                top_k=500,
            )
            return _CACHED_YUNET
        except Exception as exc:
            logger.warning("YuNet ONNX face detector unavailable; falling back to Haar cascades: %s", exc)
            _YUNET_UNAVAILABLE = True
            return None


def _load_nlp() -> Any | None:
    """Lazy-load offline spaCy NER pipeline (en_core_web_sm) for unprefixed PERSON scrubbing."""
    global _CACHED_NLP, _NER_UNAVAILABLE
    if os.getenv("SITELENS_DISABLE_NER", "").strip().lower() in {"1", "true", "yes"}:
        return None
    if _NER_UNAVAILABLE:
        return None
    if _CACHED_NLP is not None:
        return _CACHED_NLP
    with _NER_LOCK:
        if _NER_UNAVAILABLE:
            return None
        if _CACHED_NLP is not None:
            return _CACHED_NLP
        try:
            import spacy

            _CACHED_NLP = spacy.load("en_core_web_sm", disable=["parser", "lemmatizer", "attribute_ruler"])
            return _CACHED_NLP
        except Exception as exc:
            logger.debug("spaCy local NER unavailable; regex PII rules active: %s", exc)
            _NER_UNAVAILABLE = True
            return None


def warmup_privacy_cascades() -> bool:
    """Pre-load YuNet ONNX + Haar face cascades during application startup."""
    has_cascades = len(_load_cascades()) > 0
    has_yunet = _load_yunet() is not None
    return has_yunet or has_cascades


def _is_overlapping_box(box: tuple[int, int, int, int], seen: list[tuple[int, int, int, int]]) -> bool:
    bx, by, bw, bh = box
    return any(
        abs(bx - sx) < max(bw, sw) // 2 and abs(by - sy) < max(bh, sh) // 2
        for sx, sy, sw, sh in seen
    )


def sanitize_image_bytes(raw_bytes: bytes) -> ImageSanitizationResult:
    """Detect and blur human faces via YuNet ONNX + Haar fallback before storage or VLM."""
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
    seen_boxes: list[tuple[int, int, int, int]] = []
    img_h, img_w = bgr.shape[:2]

    # Stage 1: OpenCV Zoo YuNet ONNX detector (handles angled & hard-hat faces cleanly)
    yunet = _load_yunet()
    if yunet is not None and img_w >= 32 and img_h >= 32:
        with _YUNET_LOCK:
            try:
                yunet.setInputSize((img_w, img_h))
                _, faces = yunet.detect(bgr)
            except cv2.error:
                faces = None
        if faces is not None:
            for row in faces:
                rx, ry, rw, rh = int(row[0]), int(row[1]), int(row[2]), int(row[3])
                x = max(0, rx)
                y = max(0, ry)
                w = min(img_w - x, rw)
                h = min(img_h - y, rh)
                if w >= 12 and h >= 12:
                    box = (x, y, w, h)
                    if not _is_overlapping_box(box, seen_boxes):
                        seen_boxes.append(box)
                        _blur_region(bgr, *box)
                        faces_blurred += 1

    # Stage 2: OpenCV Haar frontal + profile fallback
    cascades = _load_cascades()
    if cascades:
        gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
        with _CASCADE_LOCK:
            for cascade in cascades:
                detected = cascade.detectMultiScale(gray, scaleFactor=1.15, minNeighbors=5, minSize=(28, 28))
                for x, y, w, h in detected:
                    box = (int(x), int(y), int(w), int(h))
                    if not _is_overlapping_box(box, seen_boxes):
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

    # Local spaCy NER scrub for unseen single/unprefixed personal names without hiding equipment tokens
    nlp = _load_nlp()
    if nlp is not None and out:
        doc = nlp(out)
        spans: list[tuple[int, int]] = []
        for ent in doc.ents:
            if ent.label_ != "PERSON":
                continue
            ent_txt = ent.text.strip()
            if not ent_txt or "[REDACTED" in ent_txt or _SYNTHETIC_ACTOR_RE.match(ent_txt):
                continue
            if any(ch.isdigit() for ch in ent_txt):
                continue
            tokens = [tok.lower().strip(".,;:'\"()[]{}") for tok in ent_txt.split() if tok.strip()]
            if tokens and all(tok in _DOMAIN_CAPITALIZED_WORDS for tok in tokens):
                continue
            spans.append((ent.start_char, ent.end_char))
        if spans:
            for start_c, end_c in reversed(spans):
                out = f"{out[:start_c]}{default_role}{out[end_c:]}"
                redacted = True

    def _standalone_repl(match: re.Match[str]) -> str:
        nonlocal redacted
        w1, w2 = match.group(1), match.group(2)
        phrase_low = f"{w1.lower()} {w2.lower()}"
        if phrase_low == "bill of":
            return match.group(0)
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
