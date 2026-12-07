"""Offline PDF submittal and packing-slip parser powered by IBM docling-parse + pypdfium2 + RapidOCR."""

from __future__ import annotations

import io
import logging
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pypdfium2 as pdfium
from docling_core.types.doc.page import TextCellUnit
from docling_parse.pdf_parser import DoclingPdfParser

from app.config import PayloadTooLargeError, Settings
from app.engine.delivery_reconciler import DeliveredSlipLine, DeliveryObservation
from app.extractors.vision_extractor import (
    _PO_RE,
    _SKU_RE,
    _TAG_RE,
    _VOLT_RE,
    _run_rapidocr,
)
from app.privacy.sanitizer import sanitize_image_bytes, scrub_pii_text

logger = logging.getLogger("sitelens.pdf")
_MAX_PDF_BYTES = 25 * 1024 * 1024
_MAX_PDF_PAGES = 20

_SUB_ID_RE = re.compile(r"\b(SUB-(?:[A-Z]{2,6}-)?\d{2,6}[A-Z]?)\b", re.I)
_CSI_RE = re.compile(r"(?:CSI(?:\s+DIV(?:ISION)?)?|SECTION)\s*[:#-]?\s*(\d{2}(?:\s+\d{2}\s+\d{2})?)", re.I)
_MODEL_PDF_RE = re.compile(r"(?:MODEL(?:\s+NO\.?)?|CAT\.?\s*NO\.?)\s*[:#]?\s*([A-Z0-9][A-Z0-9\- /]{3,42})", re.I)
_TONS_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(?:TONS?|TON\b|TR\b)", re.I)
_KAIC_RE = re.compile(r"(\d{2,3})\s*kAIC\b", re.I)
_PHASE_RE = re.compile(r"\b(3-?PH(?:ASE)?|1-?PH(?:ASE)?|THREE\s+PHASE|SINGLE\s+PHASE)\b", re.I)


@dataclass(frozen=True)
class PdfExtractionResult:
    """Extracted text lines, table-like rows, page count, and models used from a PDF."""

    lines: list[str]
    page_count: int
    used_ocr: bool
    models_used: list[str]


def validate_pdf_bytes(raw_bytes: bytes) -> None:
    """Ensure uploaded payload is non-empty, within 25 MB, and begins with %PDF- magic bytes."""
    if not raw_bytes:
        raise ValueError("Empty PDF upload; select a valid engineering submittal or packing slip PDF.")
    if len(raw_bytes) > _MAX_PDF_BYTES:
        raise PayloadTooLargeError("PDF exceeds 25 MB limit.")
    if not raw_bytes.lstrip().startswith(b"%PDF-"):
        raise ValueError("Unsupported file header; upload a valid .pdf document.")


def extract_pdf_lines(raw_bytes: bytes) -> PdfExtractionResult:
    """Extract ordered text lines using IBM docling-parse with pypdfium2 + RapidOCR scanned fallback."""
    validate_pdf_bytes(raw_bytes)
    parser = DoclingPdfParser()
    lines: list[str] = []
    scanned_page_indices: list[int] = []
    models_used = ["docling-parse-v2"]
    total_pages = 0
    doc: Any = None
    try:
        doc = parser.load(path_or_stream=io.BytesIO(raw_bytes))
        total_pages = int(doc.number_of_pages())
        num_pages = min(_MAX_PDF_PAGES, total_pages)
        for page_no, seg_page in doc.iterate_pages():
            if page_no > num_pages:
                break
            page_lines = [
                str(cell.text).strip()
                for cell in seg_page.iterate_cells(unit_type=TextCellUnit.LINE)
                if getattr(cell, "text", None) and str(cell.text).strip()
            ]
            char_total = sum(len(ln) for ln in page_lines)
            if char_total >= 20:
                lines.extend(page_lines)
            else:
                scanned_page_indices.append(page_no - 1)
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"Unreadable or malformed PDF document: {exc}") from exc
    finally:
        if doc is not None:
            try:
                doc.unload()
            except Exception:
                pass

    used_ocr = False
    if scanned_page_indices:
        pdf_doc = None
        try:
            pdf_doc = pdfium.PdfDocument(raw_bytes)
            for idx in scanned_page_indices:
                if idx < 0 or idx >= len(pdf_doc):
                    continue
                page = pdf_doc[idx]
                pw, ph = page.get_size()
                render_scale = min(2.0, 2200.0 / max(float(pw), float(ph), 1.0))
                pil_img = page.render(scale=max(0.5, render_scale)).to_pil()
                buf = io.BytesIO()
                pil_img.save(buf, format="PNG")
                sanitized = sanitize_image_bytes(buf.getvalue())
                ocr_texts, _, _, used_clahe = _run_rapidocr(sanitized.sanitized_bytes)
                if ocr_texts:
                    lines.extend(ocr_texts)
                    used_ocr = True
                    if "rapidocr-en-v4" not in models_used:
                        models_used.append("rapidocr-en-v4")
                    if used_clahe and "opencv-clahe-rot-v1" not in models_used:
                        models_used.append("opencv-clahe-rot-v1")
        except ValueError:
            raise
        except Exception as exc:
            raise ValueError(f"Failed rendering scanned PDF pages: {exc}") from exc
        finally:
            if pdf_doc is not None:
                pdf_doc.close()

    return PdfExtractionResult(
        lines=lines,
        page_count=total_pages,
        used_ocr=used_ocr,
        models_used=models_used,
    )


def parse_submittal_pdf(raw_bytes: bytes, source_label: str = "submittal.pdf") -> dict[str, Any]:
    """Parse engineering submittal PDF into structured JSON specs compatible with SiteLens submittals."""
    safe_label = Path(source_label).name or "submittal.pdf"
    extracted = extract_pdf_lines(raw_bytes)
    joined = "\n".join(extracted.lines)
    scrubbed = scrub_pii_text(joined, default_role="ENG-01")
    clean_text = scrubbed.clean_text

    sub_m = _SUB_ID_RE.search(clean_text)
    csi_m = _CSI_RE.search(clean_text)
    model_m = _MODEL_PDF_RE.search(clean_text)
    volt_m = _VOLT_RE.search(clean_text)
    tons_m = _TONS_RE.search(clean_text)
    kaic_m = _KAIC_RE.search(clean_text)
    phase_m = _PHASE_RE.search(clean_text)

    upper = clean_text.upper()
    status = "PENDING_REVIEW"
    if "APPROVED AS NOTED" in upper or "APPROVED_AS_NOTED" in upper:
        status = "APPROVED_AS_NOTED"
    elif "REJECTED" in upper:
        status = "REJECTED"
    elif "APPROVED" in upper:
        status = "APPROVED"

    key_specs: dict[str, Any] = {}
    if volt_m:
        key_specs["voltage"] = volt_m.group(1).replace(" ", "").upper()
    if phase_m:
        key_specs["phase"] = "3-Phase" if "3" in phase_m.group(1) or "THREE" in phase_m.group(1).upper() else "1-Phase"
    if tons_m:
        key_specs["cooling_capacity_tons"] = float(tons_m.group(1))
    if kaic_m:
        key_specs["short_circuit_kaic"] = int(kaic_m.group(1))
    if "SPRING ISOLATOR" in upper:
        key_specs["vibration_isolation"] = "Spring Isolators Required"
    if "NEUTRAL LUG" in upper:
        key_specs["neutral_lug_kit"] = "Required per submittal markup"

    note_lines = [
        ln
        for ln in clean_text.splitlines()
        if any(kw in ln.upper() for kw in ("NOTE:", "REQUIREMENT:", "CLEARANCE", "ISOLATOR", "PENTHOUSE", "ROOF"))
    ]
    if note_lines:
        key_specs["notes"] = "; ".join(note_lines[:3])

    sub_id_val = sub_m.group(1).upper() if sub_m else f"SUB-PDF-{abs(hash(safe_label)) % 9000 + 1000}"
    excluded_tags = {"ENG-01", "SUPT-01", "DRIVER-ANON", "USER-ANON"}
    tags = sorted(
        {
            m.group(1).upper()
            for m in _TAG_RE.finditer(clean_text)
            if m.group(1).upper() not in excluded_tags
            and not (sub_m and m.group(1).upper() in sub_m.group(1).upper())
        }
    )
    first_title = next((ln for ln in extracted.lines if len(ln) >= 6), "Engineering Submittal")

    return {
        "source_label": safe_label,
        "submittal_id": sub_id_val,
        "title": scrub_pii_text(first_title, default_role="ENG-01").clean_text[:140],
        "csi_division": csi_m.group(1).split()[0] if csi_m else "23",
        "status": status,
        "page_count": extracted.page_count,
        "model": model_m.group(1).strip() if model_m else None,
        "asset_tags": tags[:12],
        "key_specs": key_specs,
        "models_used": extracted.models_used,
        "pii_redacted": scrubbed.pii_redacted,
        "line_preview": clean_text.splitlines()[:18],
    }


def extract_pdf_delivery_observation(
    settings: Settings,
    *,
    pdf_bytes: bytes,
    source_label: str = "packing_slip.pdf",
    po_number_hint: str | None = None,
    driver_id: str = "DRIVER-ANON",
) -> DeliveryObservation:
    """Convert a PDF packing slip into a structured DeliveryObservation using IBM docling-parse."""
    safe_label = Path(source_label).name or "packing_slip.pdf"
    extracted = extract_pdf_lines(pdf_bytes)
    combined = "\n".join(extracted.lines)
    po_m = _PO_RE.search(combined)
    po_id = (po_number_hint.strip().upper() if po_number_hint and po_number_hint.strip() else None) or (
        po_m.group(1).upper() if po_m else None
    )

    slip_lines: list[DeliveredSlipLine] = []
    bboxes: list[str] = []
    any_redacted = False
    for idx, line in enumerate(extracted.lines):
        scrubbed_line = scrub_pii_text(line, default_role="DRIVER-ANON")
        if scrubbed_line.pii_redacted:
            any_redacted = True
        upper_ln = line.upper()
        if "NOTE:" in upper_ln or "DO NOT SIGN" in upper_ln:
            continue
        bboxes.append(f"pdf line {idx + 1}: '{scrubbed_line.clean_text[:90]}'")
        tag_m = _TAG_RE.search(line)
        sku_m = None if tag_m else _SKU_RE.search(line)
        token = tag_m.group(1).upper() if tag_m else (sku_m.group(1).upper() if sku_m else None)
        if not token or token.startswith("PO-"):
            continue
        # Parse trailing/piped/spaced quantity on line (e.g. "LUG-KIT-400A | 4" or "LUG-KIT-400A  4 EA")
        qty_m = (
            re.search(rf"{re.escape(token)}\s*[|:]\s*(\d{{1,4}})\b", upper_ln)
            or re.search(rf"{re.escape(token)}\b.*?\bQTY\s*[:#]?\s*(\d{{1,4}})\b", upper_ln)
            or re.search(rf"{re.escape(token)}\b.*?\b(\d{{1,4}})\s*(?:EA|PCS|UNITS?|BOX(?:ES)?)\b", upper_ln)
        )
        qty_val: int | None = int(qty_m.group(1)) if qty_m else None
        if qty_val is None:
            for probe in extracted.lines[idx + 1 : idx + 3]:
                cleaned = probe.strip(" |:")
                if cleaned.isdigit():
                    qty_val = int(cleaned)
                    break
        if qty_val is not None:
            slip_lines.append(
                DeliveredSlipLine(
                    sku=token if sku_m else None,
                    asset_tag=token if tag_m else None,
                    delivered_qty=qty_val,
                    ocr_bbox_ref=f"docling line {idx + 1}: '{token}' -> qty={qty_val}",
                )
            )

    return DeliveryObservation(
        source_label=safe_label,
        po_id=po_id,
        driver_id=driver_id,
        lines=slip_lines,
        ocr_quality=0.96 if slip_lines else 0.45,
        ocr_bboxes=bboxes[:12],
        models_used=extracted.models_used,
        input_tokens=0,
        output_tokens=0,
        faces_blurred=0,
        plates_blurred=0,
        mode="local" if settings.mode != "hybrid" else "hybrid",
        pii_redacted=any_redacted,
    )
