"""Dual-stage Vision + RapidOCR extractor with privacy sanitization first."""

from __future__ import annotations

import base64
import binascii
import io
import json
import logging
import re
import threading
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image
from rapidocr_onnxruntime import RapidOCR

from app.config import MAX_IMAGE_BYTES, PayloadTooLargeError, Settings, resolve_safe_fixture_path
from app.engine.delivery_reconciler import DeliveredSlipLine, DeliveryObservation
from app.engine.spatial_checker import EquipmentObservation
from app.privacy.sanitizer import sanitize_image_bytes, warmup_privacy_cascades

logger = logging.getLogger("sitelens.vision")
_OCR_INSTANCE: RapidOCR | None = None
_OCR_LOCK = threading.Lock()

_TAG_RE = re.compile(
    r"\b(?!PO-\d|SUB-\d|ACT-\d|REV-\d|ISO-\d|UL-\d|SN-\d)"
    r"(CH-\d+[A-Z]?|GEN-(?:MED-)?\d+[A-Z]?|SWB-[A-Z0-9]+|LP-\d+[A-Z]?|PUMP-[A-Z0-9]+|"
    r"AHU-\d+[A-Z]?|UPS-\d+[A-Z]?|XFMR-\d+[A-Z]?|SCRUB-\d+[A-Z]?|N2-SKID-\d+[A-Z]?|"
    r"ATS-ICU-\d+[A-Z]?|PMP-\d+|LUG-KIT-\d+A?|HGR-[A-Z0-9-]+|[A-Z]{2,8}-\d{1,4}[A-Z]?)\b",
    re.I,
)
_SERIAL_RE = re.compile(r"(?:SERIAL\s*NO|SERIAL|S\s*/\s*N)\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{4,18}[A-Z0-9])", re.I)
_MODEL_RE = re.compile(r"(?:MODEL)\s*[:#]?\s*([A-Z0-9\- ]{4,36})", re.I)
_VOLT_RE = re.compile(
    r"\b(480/277\s*V|480\s*V|415\s*V|400\s*V|380\s*V|277\s*V|240\s*V|230\s*V|208\s*V|120\s*V|600\s*V)\b",
    re.I,
)
_PO_RE = re.compile(r"(PO-(?:[A-Z]{2,6}-\d{1,6}|\d{3,6}))(?=\D|$)", re.I)
_SKU_RE = re.compile(r"\b([A-Z]{2,5}-[A-Z0-9]{2,8}(?:-[A-Z0-9]{1,8})?)\b")
_BBOX_COORDS_RE = re.compile(r"^bbox \[(-?\d+),\s*(-?\d+),\s*(-?\d+),\s*(-?\d+)\]:")
_SHIP_LABEL_QTY_RE = re.compile(r"\b(?:SHIPPED|SHIP|DELIVERED|QTY)\s*[:=#]?\s*(\d{1,4})\b", re.I)
_UNIT_WORDS = frozenset({"EA", "EACH", "KIT", "IKIT", "PCS", "PC", "SET", "BOX", "UNIT", "UNITS", "LOT"})
_ZONE_RE = re.compile(
    r"(L[234]-[A-Z0-9-]+|MER-[A-Z0-9-]+|AUR-[A-Z0-9-]+|SAH-[A-Z0-9-]+|"
    r"YARD-PAD-\d+|GATE-B-RECEIVING|WH-RACK-B\d+|BAY-[A-Z0-9-]+|"
    r"ROOM\s*\d{3}|NORTH\s*PAD|CONCOURSE\s*ROOF|CLEANROOM\s*BAY\s*[A-Z0-9]+|SWITCHROOM\s*[A-Z0-9]+)"
    r"|(?:ZONE|ROOM|AREA|LOC(?:ATION)?)\s*[:#]\s*(?!(?:ROOM|ZONE|AREA|LEVEL|FLOOR)\b)([A-Z0-9]+-[A-Z0-9-]{1,22})",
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
        with _OCR_LOCK:
            if _OCR_INSTANCE is None:
                _OCR_INSTANCE = RapidOCR()
    return _OCR_INSTANCE


def is_ocr_ready() -> bool:
    """Return True once the RapidOCR singleton has finished initializing."""
    return _OCR_INSTANCE is not None


def warmup_vision_models() -> bool:
    """Pre-load RapidOCR and OpenCV Haar face cascades safely during startup."""
    try:
        _get_ocr()
        cascades_ok = warmup_privacy_cascades()
        return is_ocr_ready() and cascades_ok
    except Exception as exc:
        logger.warning("Vision model warmup failed: %s", exc)
        return False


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
                raise PayloadTooLargeError(f"Input file exceeds {max_bytes} bytes limit")
            return data, safe_path.name

    try:
        decoded = base64.b64decode(stripped, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise FileNotFoundError(f"Input path does not exist and is not valid base64: {exc}") from exc
    if len(decoded) > max_bytes:
        raise PayloadTooLargeError(f"Base64 payload exceeds {max_bytes} bytes limit")
    return decoded, "uploaded_capture.png"


def _run_rapidocr_array(arr: np.ndarray) -> tuple[list[str], list[str], float]:
    """Run RapidOCR on an RGB numpy array -> (texts, bbox_citations, mean_score)."""
    result, _ = _get_ocr()(arr)
    if not result:
        return [], [], 0.0

    texts: list[str] = []
    bboxes: list[str] = []
    scores: list[float] = []

    for item in result:
        box, txt, conf = item[0], str(item[1]).strip(), float(item[2])
        if not txt:
            continue
        xs = [int(pt[0]) for pt in box]
        ys = [int(pt[1]) for pt in box]
        bbox = [min(xs), min(ys), max(xs), max(ys)]
        texts.append(txt)
        bboxes.append(f"bbox {bbox}: '{txt}' (ocr={conf:.2f})")
        scores.append(conf)

    mean_conf = sum(scores) / len(scores) if scores else 0.0
    return texts, bboxes, mean_conf


def _enhance_clahe_rgb(rgb_arr: np.ndarray) -> np.ndarray:
    """Apply CLAHE local contrast enhancement on luminance channel for stamped metal plates."""
    lab = cv2.cvtColor(rgb_arr, cv2.COLOR_RGB2LAB)
    l_ch, a_ch, b_ch = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=2.4, tileGridSize=(8, 8))
    enhanced_l = clahe.apply(l_ch)
    merged = cv2.merge((enhanced_l, a_ch, b_ch))
    return cv2.cvtColor(merged, cv2.COLOR_LAB2RGB)


def _detect_qr_payload(image_bytes: bytes) -> str | None:
    """Fast-path asset/PO QR decoding via OpenCV QRCodeDetector on raw and CLAHE frames."""
    pil_img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    rgb = np.array(pil_img)
    detector = cv2.QRCodeDetector()
    for frame in (rgb, _enhance_clahe_rgb(rgb)):
        bgr = cv2.cvtColor(frame, cv2.COLOR_RGB2BGR)
        try:
            decoded, _, _ = detector.detectAndDecode(bgr)
        except cv2.error:
            decoded = ""
        cleaned = decoded.strip() if isinstance(decoded, str) else ""
        if cleaned:
            return cleaned
    return None


def _has_domain_token(texts: list[str]) -> bool:
    combined = "\n".join(texts)
    return bool(_TAG_RE.search(combined) or _SERIAL_RE.search(combined) or _PO_RE.search(combined))


def _run_rapidocr(image_bytes: bytes) -> tuple[list[str], list[str], float, bool]:
    """Run RapidOCR with zero-overhead fast pass plus CLAHE + 90/270/180 rotation fallback.

    Returns (texts, bbox_citations, mean_score, used_enhancement).
    """
    pil_img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    arr = np.array(pil_img)
    texts, bboxes, mean_conf = _run_rapidocr_array(arr)
    combined = "\n".join(texts)

    # Glare/unreadable explicit fixture placeholders stay cleanly at first pass
    if "????" in combined or "****" in combined or "UNREADABLE" in combined.upper():
        return texts, bboxes, mean_conf, False

    if texts and mean_conf >= 0.58 and _has_domain_token(texts):
        return texts, bboxes, mean_conf, False

    best: tuple[tuple[int, int, float], list[str], list[str], float, str] = (
        (1 if _has_domain_token(texts) else 0, len(texts), mean_conf),
        texts,
        bboxes,
        mean_conf,
        "raw-0deg",
    )

    clahe_arr = _enhance_clahe_rgb(arr)
    candidates: list[tuple[str, np.ndarray]] = [
        ("clahe-0deg", clahe_arr),
        ("clahe-90deg", cv2.rotate(clahe_arr, cv2.ROTATE_90_CLOCKWISE)),
        ("clahe-270deg", cv2.rotate(clahe_arr, cv2.ROTATE_90_COUNTERCLOCKWISE)),
        ("clahe-180deg", cv2.rotate(clahe_arr, cv2.ROTATE_180)),
    ]
    for label, variant in candidates:
        v_texts, v_bboxes, v_conf = _run_rapidocr_array(variant)
        v_key = (1 if _has_domain_token(v_texts) else 0, len(v_texts), v_conf)
        if v_key > best[0]:
            best = (v_key, v_texts, v_bboxes, v_conf, label)
            # Stop early if rotation + CLAHE recovered a crisp domain token
            if v_key[0] == 1 and v_conf >= 0.78:
                break

    used_enhancement = best[4] != "raw-0deg"
    final_bboxes = list(best[2])
    if used_enhancement and best[1]:
        final_bboxes.append(f"preprocess: {best[4]} recovered text")
    return best[1], final_bboxes, best[3], used_enhancement


def _maybe_gemini_vision(
    settings: Settings, sanitized_bytes: bytes, prompt: str
) -> tuple[dict[str, Any] | None, int, int]:
    """Optional Gemini multimodal extraction in hybrid mode; fails open to local OCR."""
    if settings.mode != "hybrid" or not settings.gemini_api_key:
        return None, 0, 0
    try:
        from google import genai
        from google.genai import types

        client = genai.Client(
            api_key=settings.gemini_api_key,
            http_options=types.HttpOptions(
                timeout=12000,
                retry_options=types.HttpRetryOptions(attempts=1),
            ),
        )
        resp = client.models.generate_content(
            model=settings.gemini_vision_model,
            contents=types.Content(
                parts=[
                    types.Part.from_bytes(data=sanitized_bytes, mime_type="image/png"),
                    types.Part.from_text(text=prompt),
                ]
            ),
            config=types.GenerateContentConfig(response_mime_type="application/json"),
        )
        raw_text = resp.text or "{}"
        parsed = json.loads(raw_text)
        usage = getattr(resp, "usage_metadata", None)
        in_tok = int(getattr(usage, "prompt_token_count", 0) or 0)
        out_tok = int(getattr(usage, "candidates_token_count", 0) or 0)
        return parsed if isinstance(parsed, dict) else None, in_tok, out_tok
    except Exception as exc:
        logger.warning("Gemini vision extraction failed; falling back to RapidOCR: %s", exc)
        return None, 0, 0


def extract_equipment_observation(
    settings: Settings,
    *,
    image_path_or_b64: str,
    observed_zone_hint: str | None = None,
    qr_text: str | None = None,
) -> EquipmentObservation:
    """Sanitize image, run RapidOCR (+ optional Gemini Vision), and parse equipment fields."""
    raw_bytes, source_label = load_input_bytes(
        image_path_or_b64,
        fixtures_root=settings.data_dir / "fixtures",
    )
    sanitized = sanitize_image_bytes(raw_bytes)
    qr_detected = _detect_qr_payload(sanitized.sanitized_bytes)
    texts, bboxes, mean_conf, used_clahe = _run_rapidocr(sanitized.sanitized_bytes)

    combined = "\n".join(texts)
    effective_qr = "\n".join(part for part in (qr_text, qr_detected) if part)
    if effective_qr:
        combined = f"{combined}\n{effective_qr}"
    if qr_detected:
        bboxes.insert(0, f"QRCodeDetector decoded: '{qr_detected}' (ocr=0.99)")

    models_used = ["rapidocr-en-v4"]
    if used_clahe:
        models_used.append("opencv-clahe-rot-v1")
    if qr_detected:
        models_used.insert(0, "opencv-qr-v1")
    in_tok = 0
    out_tok = 0
    gemini_data, in_tok, out_tok = _maybe_gemini_vision(
        settings,
        sanitized.sanitized_bytes,
        (
            "Extract JSON keys {asset_tag, serial, model, observed_zone_id, observed_voltage} "
            "from this construction equipment nameplate. Return null for any unreadable field."
        ),
    )
    if gemini_data is not None:
        models_used.insert(0, settings.gemini_vision_model)

    # Parse deterministic regexes over OCR lines
    tag_m = _TAG_RE.search(combined)
    serial_m = _SERIAL_RE.search(combined)
    model_m = _MODEL_RE.search(combined)
    volt_m = _VOLT_RE.search(combined)
    zone_m = _ZONE_RE.search(combined)

    asset_tag_raw = _as_clean_str(gemini_data.get("asset_tag")) if gemini_data else None
    asset_tag = (asset_tag_raw.upper() if asset_tag_raw else None) or (tag_m.group(1).upper() if tag_m else None)
    serial_raw = _as_clean_str(gemini_data.get("serial")) if gemini_data else None
    serial = (serial_raw.upper() if serial_raw else None) or (serial_m.group(1).upper() if serial_m else None)
    model_val = (_as_clean_str(gemini_data.get("model")) if gemini_data else None) or (
        model_m.group(1).strip() if model_m else None
    )
    if model_val and "?" in model_val:
        model_val = None

    volt_raw = _as_clean_str(gemini_data.get("observed_voltage")) if gemini_data else None
    if volt_raw:
        gv = _VOLT_RE.search(volt_raw)
        voltage: str | None = (
            gv.group(1).replace(" ", "").upper() if gv else re.sub(r"[^A-Z0-9/]", "", volt_raw.upper())
        )
    else:
        voltage = volt_m.group(1).replace(" ", "").upper() if volt_m else None
    zone_raw = _as_clean_str(gemini_data.get("observed_zone_id")) if gemini_data else None
    zone_val = (
        _as_clean_str(observed_zone_hint)
        or (zone_raw.upper() if zone_raw else None)
        or (((zone_m.group(1) or zone_m.group(2)) or "").upper() if zone_m else None)
    )

    # Penalize OCR quality if image has glare placeholders or very little legible text
    ocr_quality = mean_conf if texts else (0.99 if qr_detected and (asset_tag or serial) else 0.2)
    if qr_detected and (tag_m or serial_m):
        ocr_quality = max(ocr_quality, 0.99)
    if "????" in combined or "****" in combined or "UNREADABLE" in combined.upper():
        ocr_quality = min(ocr_quality, 0.42)
    elif not asset_tag and not serial:
        ocr_quality = min(ocr_quality, 0.48)
    elif not tag_m and not serial_m and gemini_data is not None:
        # Local OCR extracted neither tag nor serial; cap certainty if relied on VLM only
        ocr_quality = min(ocr_quality, 0.85)

    return EquipmentObservation(
        source_label=source_label,
        asset_tag=asset_tag,
        serial=serial,
        model=model_val,
        observed_zone_id=zone_val,
        observed_voltage=voltage,
        ocr_quality=round(max(0.0, min(1.0, ocr_quality)), 4),
        ocr_bboxes=bboxes,
        models_used=models_used,
        input_tokens=in_tok,
        output_tokens=out_tok,
        faces_blurred=sanitized.faces_blurred,
        plates_blurred=sanitized.plates_blurred,
        mode=settings.mode,
    )


def _parse_ocr_bboxes(bboxes: list[str], text_count: int) -> list[tuple[int, int, int, int]] | None:
    """Extract [x1, y1, x2, y2] tuples aligned 1-to-1 with OCR text boxes."""
    coords: list[tuple[int, int, int, int]] = []
    for entry in bboxes:
        m = _BBOX_COORDS_RE.match(entry)
        if m:
            coords.append((int(m.group(1)), int(m.group(2)), int(m.group(3)), int(m.group(4))))
    if len(coords) != text_count or text_count == 0:
        return None
    return coords


def _is_skip_slip_row(row_upper: str) -> bool:
    """Return True for non-item packing slip rows (notes, warnings, headers, metadata)."""
    if (
        "NOTE:" in row_upper
        or "RECEIVINGNOTE" in row_upper
        or "RECEIVING NOTE" in row_upper
        or "DONOTSIGN" in row_upper
        or "DO NOT SIGN" in row_upper
        or "BILL OF LADING" in row_upper
        or "BILLOFLADING" in row_upper
        or "PACKING SLIP" in row_upper
        or "PACKINGSLIP" in row_upper
        or "PROJECT:" in row_upper
        or "CARRIER:" in row_upper
        or "DRIVERID:" in row_upper
        or "DRIVER ID:" in row_upper
        or "PONUMBER:" in row_upper
        or "PO NUMBER:" in row_upper
    ):
        return True
    if "SKU" in row_upper and any(k in row_upper for k in ("DESCRIPTION", "ORD", "SHIP", "DELIVERED", "TAG", "LINE")):
        return True
    return False


def _header_prefers_first_qty(texts: list[str]) -> bool:
    """Detect QTY | UNIT_PRICE style tables where currency/price columns follow QTY."""
    for txt in texts:
        upper = txt.upper()
        if ("QTY" in upper or "DELIVERED" in upper) and any(
            k in upper for k in ("PRICE", "UNIT_PRICE", "AMOUNT", "TOTAL", "COST")
        ):
            return not any(k in upper for k in ("ORD", "SHIP"))
    return False


def _is_hyphen_bounded(txt: str, start: int, end: int) -> bool:
    """Return True if a regex match is a sub-fragment inside a larger hyphenated token."""
    left_hyphen = start > 0 and txt[start - 1] == "-"
    right_hyphen = end < len(txt) and txt[end] == "-"
    return left_hyphen or right_hyphen


def _find_row_tokens(txt: str) -> tuple[str | None, int | None, str | None, int | None]:
    """Return (asset_tag, tag_end, sku, sku_end) for a single OCR text chunk without double-matching."""
    asset_tag: str | None = None
    tag_end: int | None = None
    masked = txt
    for tag_m in _TAG_RE.finditer(txt):
        if _is_hyphen_bounded(txt, tag_m.start(), tag_m.end()):
            continue
        cand = tag_m.group(1).upper()
        if cand.startswith("PO-"):
            continue
        asset_tag = cand
        tag_end = tag_m.end()
        masked = f"{txt[:tag_m.start()]}{' ' * (tag_m.end() - tag_m.start())}{txt[tag_m.end():]}"
        break

    # Mask PO numbers so they are never treated as SKUs
    for po_m in _PO_RE.finditer(masked):
        masked = f"{masked[:po_m.start()]}{' ' * (po_m.end() - po_m.start())}{masked[po_m.end():]}"

    sku: str | None = None
    sku_end: int | None = None
    for sku_m in _SKU_RE.finditer(masked):
        if _is_hyphen_bounded(masked, sku_m.start(), sku_m.end()):
            continue
        cand_sku = sku_m.group(1).upper()
        if not cand_sku.startswith("PO-") and not re.fullmatch(r"\d{4}-\d{2}(?:-\d{2})?", cand_sku):
            sku = cand_sku
            sku_end = sku_m.end()
            break

    return asset_tag, tag_end, sku, sku_end


def _extract_pure_int_tokens(text_chunks: list[str]) -> list[int]:
    """Collect pure integer quantity cells, skipping currency, percentages, decimals, and #refs."""
    nums: list[int] = []
    for chunk in text_chunks:
        for raw_part in re.split(r"[\s|]+", chunk.strip()):
            if not raw_part:
                continue
            if raw_part[0] in "#$€£" or raw_part.endswith("%") or "." in raw_part or "," in raw_part:
                continue
            cleaned = raw_part.strip(" |:")
            if cleaned.isdigit() and 1 <= len(cleaned) <= 4:
                nums.append(int(cleaned))
    return nums


def _group_boxes_into_rows(
    texts: list[str], coords: list[tuple[int, int, int, int]]
) -> list[list[tuple[str, tuple[int, int, int, int]]]]:
    """Group OCR boxes into horizontal table rows by vertical overlap and sort left-to-right."""
    items = sorted(
        zip(texts, coords, strict=True),
        key=lambda item: ((item[1][1] + item[1][3]) / 2.0, item[1][0]),
    )
    rows: list[list[tuple[str, tuple[int, int, int, int]]]] = []
    row_spans: list[tuple[int, int]] = []
    for txt, box in items:
        _, by1, _, by2 = box
        bh = max(1, by2 - by1)
        by_mid = (by1 + by2) / 2.0
        placed = False
        for r_idx, (ry1, ry2) in enumerate(row_spans):
            rh = max(1, ry2 - ry1)
            ry_mid = (ry1 + ry2) / 2.0
            overlap = min(by2, ry2) - max(by1, ry1)
            if overlap >= 0.35 * min(bh, rh) or abs(by_mid - ry_mid) <= 0.55 * max(bh, rh):
                rows[r_idx].append((txt, box))
                row_spans[r_idx] = (min(ry1, by1), max(ry2, by2))
                placed = True
                break
        if not placed:
            rows.append([(txt, box)])
            row_spans.append((by1, by2))

    for row in rows:
        row.sort(key=lambda item: (item[1][0], item[1][2]))
    return rows


def _extract_row_line(
    row_texts: list[str],
    *,
    prefer_first_qty: bool,
) -> tuple[str | None, str | None, int | None, int | None]:
    """Extract (sku, asset_tag, delivered_qty, last_token_box_idx) from a single row's left-to-right texts."""
    sku: str | None = None
    asset_tag: str | None = None
    last_token_idx = -1
    last_token_end = 0
    token_boxes: list[tuple[str, str]] = []

    for idx, txt in enumerate(row_texts):
        tag_cand, tag_end, sku_cand, sku_end = _find_row_tokens(txt)
        if tag_cand and asset_tag is None:
            asset_tag = tag_cand
            token_boxes.append((tag_cand, txt.upper()))
            if (idx, tag_end or 0) > (last_token_idx, last_token_end):
                last_token_idx, last_token_end = idx, (tag_end or 0)
        if sku_cand and sku is None:
            sku = sku_cand
            token_boxes.append((sku_cand, txt.upper()))
            if (idx, sku_end or 0) > (last_token_idx, last_token_end):
                last_token_idx, last_token_end = idx, (sku_end or 0)

    if not sku and not asset_tag:
        return None, None, None, None

    tail_chunks: list[str] = []
    inline_tail = row_texts[last_token_idx][last_token_end:]
    if inline_tail.strip():
        tail_chunks.append(inline_tail)
    tail_chunks.extend(row_texts[last_token_idx + 1 :])
    tail_upper = " ".join(tail_chunks).upper()

    # 1. Explicit SHIPPED/SHIP/DELIVERED/QTY label on the row tail
    ship_m = _SHIP_LABEL_QTY_RE.search(tail_upper)
    if ship_m:
        return sku, asset_tag, int(ship_m.group(1)), last_token_idx

    # 2. Trailing numeric cells on the same row (rightmost handles ORD | SHIP columns)
    pure_nums = _extract_pure_int_tokens(tail_chunks)
    if pure_nums:
        qty_val = pure_nums[0] if prefer_first_qty else pure_nums[-1]
        return sku, asset_tag, qty_val, last_token_idx

    # 3. Fallback explicit pipe format "<TOKEN>|<QTY><UNIT>" when no whitespace-separated int cell matched
    for tok, box_upper in token_boxes:
        inline_qty = re.search(rf"{re.escape(tok)}\s*[|]\s*(\d{{1,4}})\b", box_upper)
        if inline_qty:
            return sku, asset_tag, int(inline_qty.group(1)), last_token_idx

    return sku, asset_tag, None, last_token_idx


def _recover_row_tail_boxes(
    rgb_arr: np.ndarray,
    row: list[tuple[str, tuple[int, int, int, int]]],
    last_token_idx: int,
) -> tuple[list[tuple[str, tuple[int, int, int, int]]], list[str]]:
    """Re-OCR a cropped horizontal tail strip to recover thin isolated digits like '1'."""
    img_h, img_w = rgb_arr.shape[:2]
    anchor_x2 = 0
    for idx, (txt, (_, _, x2, _)) in enumerate(row):
        if idx <= last_token_idx:
            anchor_x2 = max(anchor_x2, x2)
            continue
        cleaned = txt.strip(" |:")
        if cleaned.isdigit() or cleaned.upper() in _UNIT_WORDS:
            break
        anchor_x2 = max(anchor_x2, x2)

    x_start = anchor_x2 + 2
    if x_start >= img_w - 20:
        return row, []

    row_y1 = min(box[1] for _, box in row)
    row_y2 = max(box[3] for _, box in row)
    y_pad = max(6, (row_y2 - row_y1) // 3)
    crop_y1 = max(0, row_y1 - y_pad)
    crop_y2 = min(img_h, row_y2 + y_pad)
    if crop_y2 <= crop_y1:
        return row, []

    strip = rgb_arr[crop_y1:crop_y2, x_start:img_w]
    strip_texts, strip_bboxes, _ = _run_rapidocr_array(strip)
    strip_coords = _parse_ocr_bboxes(strip_bboxes, len(strip_texts))
    if not strip_texts or strip_coords is None:
        return row, []

    recovered: list[tuple[str, tuple[int, int, int, int]]] = []
    new_bbox_strs: list[str] = []
    for s_txt, (sx1, sy1, sx2, sy2), s_bbox in zip(strip_texts, strip_coords, strip_bboxes, strict=True):
        full_box = (sx1 + x_start, sy1 + crop_y1, sx2 + x_start, sy2 + crop_y1)
        recovered.append((s_txt, full_box))
        conf_m = re.search(r"\(ocr=([0-9.]+)\)\s*$", s_bbox)
        conf_suffix = f" (ocr={conf_m.group(1)})" if conf_m else ""
        new_bbox_strs.append(f"bbox {list(full_box)}: '{s_txt}'{conf_suffix}")

    kept_prefix = [item for item in row if item[1][0] < x_start]
    merged = sorted([*kept_prefix, *recovered], key=lambda item: (item[1][0], item[1][2]))
    return merged, new_bbox_strs


def _parse_slip_lines_from_ocr(
    texts: list[str],
    bboxes: list[str],
    *,
    sanitized_bytes: bytes | None = None,
    used_clahe: bool = False,
) -> tuple[list[DeliveredSlipLine], list[str]]:
    """Parse DeliveredSlipLine entries from OCR texts + bboxes, with horizontal row grouping."""
    prefer_first_qty = _header_prefers_first_qty(texts)
    coords = _parse_ocr_bboxes(bboxes, len(texts))
    extra_bboxes: list[str] = []
    slip_lines: list[DeliveredSlipLine] = []

    if coords is not None:
        rgb_arr: np.ndarray | None = None
        for row in _group_boxes_into_rows(texts, coords):
            row_texts = [t for t, _ in row]
            row_upper = " ".join(t.upper() for t in row_texts)
            if _is_skip_slip_row(row_upper):
                continue

            sku, asset_tag, qty_val, last_token_idx = _extract_row_line(
                row_texts, prefer_first_qty=prefer_first_qty
            )
            if not sku and not asset_tag:
                continue

            assert last_token_idx is not None
            tail_nums = _extract_pure_int_tokens(row_texts[last_token_idx + 1 :])
            needs_tail_recovery = (
                sanitized_bytes is not None
                and not used_clahe
                and (qty_val is None or (len(tail_nums) < 2 and "|" not in row_upper))
            )
            if needs_tail_recovery and sanitized_bytes is not None:
                if rgb_arr is None:
                    rgb_arr = np.array(Image.open(io.BytesIO(sanitized_bytes)).convert("RGB"))
                updated_row, added_bboxes = _recover_row_tail_boxes(rgb_arr, row, last_token_idx)
                if added_bboxes:
                    extra_bboxes.extend(added_bboxes)
                    sku, asset_tag, qty_val, _ = _extract_row_line(
                        [t for t, _ in updated_row], prefer_first_qty=prefer_first_qty
                    )

            if qty_val is not None:
                label = " / ".join(filter(None, (sku, asset_tag)))
                slip_lines.append(
                    DeliveredSlipLine(
                        sku=sku,
                        asset_tag=asset_tag,
                        delivered_qty=qty_val,
                        ocr_bbox_ref=f"OCR row '{label}' -> qty={qty_val}",
                    )
                )
        return slip_lines, extra_bboxes

    # Text-only fallback when bboxes are unavailable (e.g., mocked OCR outputs)
    idx = 0
    while idx < len(texts):
        txt = texts[idx]
        if _is_skip_slip_row(txt.upper()):
            idx += 1
            continue
        tag0, _, sku0, _ = _find_row_tokens(txt)
        if not tag0 and not sku0:
            idx += 1
            continue

        row_end = idx + 1
        seen_tag = tag0 is not None
        seen_sku = sku0 is not None
        limit = min(len(texts), idx + 6)
        while row_end < limit:
            nxt = texts[row_end]
            if _is_skip_slip_row(nxt.upper()):
                break
            nxt_tag, _, nxt_sku, _ = _find_row_tokens(nxt)
            if (nxt_tag and seen_tag) or (nxt_sku and seen_sku):
                break
            # Stop before a standalone line index that precedes the next item's SKU/TAG
            nxt_cleaned = nxt.strip(" |:")
            if nxt_cleaned.isdigit() and row_end + 1 < len(texts):
                after_tag, _, after_sku, _ = _find_row_tokens(texts[row_end + 1])
                if after_tag or after_sku:
                    break
            if nxt_tag:
                seen_tag = True
            if nxt_sku:
                seen_sku = True
            row_end += 1

        sku, asset_tag, qty_val, _ = _extract_row_line(
            texts[idx:row_end], prefer_first_qty=prefer_first_qty
        )
        if qty_val is not None:
            label = " / ".join(filter(None, (sku, asset_tag)))
            slip_lines.append(
                DeliveredSlipLine(
                    sku=sku,
                    asset_tag=asset_tag,
                    delivered_qty=qty_val,
                    ocr_bbox_ref=f"OCR row '{label}' -> qty={qty_val}",
                )
            )
        idx = row_end

    return slip_lines, extra_bboxes


def extract_delivery_observation(
    settings: Settings,
    *,
    slip_image_path_or_b64: str,
    po_number_hint: str | None = None,
    driver_id: str = "DRIVER-ANON",
) -> DeliveryObservation:
    """Sanitize packing slip image and parse PO number + delivered line counts."""
    raw_bytes, source_label = load_input_bytes(
        slip_image_path_or_b64,
        fixtures_root=settings.data_dir / "fixtures",
    )
    sanitized = sanitize_image_bytes(raw_bytes)
    qr_detected = _detect_qr_payload(sanitized.sanitized_bytes)
    texts, bboxes, mean_conf, used_clahe = _run_rapidocr(sanitized.sanitized_bytes)
    combined = "\n".join(filter(None, (*texts, qr_detected or "")))
    if qr_detected:
        bboxes.insert(0, f"QRCodeDetector decoded: '{qr_detected}' (ocr=0.99)")

    models_used = ["rapidocr-en-v4"]
    if used_clahe:
        models_used.append("opencv-clahe-rot-v1")
    if qr_detected:
        models_used.insert(0, "opencv-qr-v1")
    gemini_data, in_tok, out_tok = _maybe_gemini_vision(
        settings,
        sanitized.sanitized_bytes,
        ("Extract JSON {po_id, lines: [{sku, asset_tag, delivered_qty}]} from this delivery packing slip."),
    )
    if gemini_data is not None:
        models_used.insert(0, settings.gemini_vision_model)

    po_m = _PO_RE.search(combined)
    po_hint_clean = _as_clean_str(po_number_hint)
    po_gemini = _as_clean_str(gemini_data.get("po_id")) if gemini_data else None
    po_id = (
        (po_hint_clean.upper() if po_hint_clean else None)
        or (po_gemini.upper() if po_gemini else None)
        or (po_m.group(1).upper() if po_m else None)
    )

    slip_lines: list[DeliveredSlipLine] = []
    if gemini_data and isinstance(gemini_data.get("lines"), list):
        for item in gemini_data["lines"]:
            if not isinstance(item, dict):
                continue
            raw_qty = item.get("delivered_qty")
            if isinstance(raw_qty, bool) or raw_qty is None:
                continue
            try:
                parsed_qty = int(raw_qty)
            except (TypeError, ValueError):
                continue
            if parsed_qty < 0:
                continue
            slip_lines.append(
                DeliveredSlipLine(
                    sku=_as_clean_str(item.get("sku")),
                    asset_tag=_as_clean_str(item.get("asset_tag")),
                    delivered_qty=parsed_qty,
                )
            )

    if not slip_lines:
        slip_lines, extra_bboxes = _parse_slip_lines_from_ocr(
            texts,
            bboxes,
            sanitized_bytes=sanitized.sanitized_bytes,
            used_clahe=used_clahe,
        )
        for extra in extra_bboxes:
            if extra not in bboxes:
                bboxes.append(extra)

    ocr_quality = (mean_conf if texts else 0.85) if slip_lines else 0.40
    return DeliveryObservation(
        source_label=source_label,
        po_id=po_id,
        driver_id=driver_id,
        lines=slip_lines,
        ocr_quality=round(max(0.0, min(1.0, ocr_quality)), 4),
        ocr_bboxes=bboxes,
        models_used=models_used,
        input_tokens=in_tok,
        output_tokens=out_tok,
        faces_blurred=sanitized.faces_blurred,
        plates_blurred=sanitized.plates_blurred,
        mode=settings.mode,
    )
