"""Privacy sanitizer: blurs faces and scrubs personal names/contacts to role IDs."""

from __future__ import annotations

import io
import logging
import re
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

logger = logging.getLogger("sitelens.privacy")
Image.MAX_IMAGE_PIXELS = 40_000_000  # Guard against decompression-bomb images

_SYNTHETIC_ACTOR_RE = re.compile(r"^(?:SUPT|DRIVER|PM|INSPECTOR|ENG|TECH|CLERK|OP|USER|ACTOR)-[A-Z0-9_-]{1,24}$")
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
    r"\b(?i:call|contact|ask|from|with|by)\s+(?-i:[A-Z][a-z'\-]{1,20}\s+[A-Z][a-z'\-]{1,20})\b"
    r"|\b(?-i:[A-Z][a-z'\-]{1,20}\s+[A-Z][a-z'\-]{1,20})\s+(?i:said|reported|noted|called|confirmed|signed|emailed|texted)\b"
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


def sanitize_image_bytes(raw_bytes: bytes) -> ImageSanitizationResult:
    """Detect and blur human faces before storing or sending image bytes to a VLM."""
    if not raw_bytes:
        raise ValueError("Empty image upload; select a non-empty PNG or JPEG capture.")
    try:
        opened = Image.open(io.BytesIO(raw_bytes))
        pil_img = ImageOps.exif_transpose(opened).convert("RGB")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ValueError("Unsupported or corrupted image file; upload a valid PNG or JPEG image.") from exc
    arr = np.array(pil_img)
    bgr = cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)

    faces_blurred = 0
    plates_blurred = 0

    data_mod = getattr(cv2, "data", None)
    cascade_dir = getattr(data_mod, "haarcascades", "") if data_mod is not None else ""
    classifier_cls = getattr(cv2, "CascadeClassifier", None)
    face_xml = Path(cascade_dir) / "haarcascade_frontalface_default.xml" if cascade_dir else None
    if not (face_xml and face_xml.is_file() and classifier_cls is not None):
        logger.warning("OpenCV Haar cascade unavailable; face detection could not initialize.")
    else:
        cascade = classifier_cls(str(face_xml))
        if not cascade.empty():
            gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
            faces = cascade.detectMultiScale(gray, scaleFactor=1.15, minNeighbors=5, minSize=(36, 36))
            for x, y, w, h in faces:
                _blur_region(bgr, int(x), int(y), int(w), int(h))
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
        head, tail = phrase.split(" ", 1)
        if head.lower() in {"call", "contact", "ask", "from", "with", "by"}:
            return f"{head} {default_role}"
        verb = phrase.rsplit(" ", 1)[-1]
        if verb.lower() in {"said", "reported", "noted", "called", "confirmed", "signed", "emailed", "texted"}:
            return f"{default_role} {verb}"
        return default_role

    out = _CONTEXT_PERSON_RE.sub(_ctx_repl, out)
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
