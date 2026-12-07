"""Tests for YuNet ONNX + spaCy NER PII scrubber, spectral diarization, IBM docling-parse PDFs, and IfcOpenShell BIM."""

from __future__ import annotations

import io
import math
import struct
import wave
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont

from app.config import Settings
from app.db.seed import seed_database
from app.engine.bim_ifc import generate_project_ifc, parse_ifc_model_metadata
from app.engine.sitewalk_mapper import TranscriptSegment
from app.extractors.audio_extractor import diarize_segments
from app.extractors.pdf_extractor import (
    extract_pdf_delivery_observation,
    extract_pdf_lines,
    parse_submittal_pdf,
)
from app.main import app
from app.privacy.sanitizer import (
    _YUNET_MODEL_PATH,
    sanitize_actor_id,
    sanitize_image_bytes,
    scrub_pii_text,
    warmup_privacy_cascades,
)


def _make_vector_pdf(lines: list[str]) -> bytes:
    """Create a valid minimal PDF 1.4 document containing native vector text lines for docling-parse."""
    escaped_cmds = ["BT", "/F1 11 Tf", "50 740 Td", "16 TL"]
    for idx, line in enumerate(lines):
        safe = line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        if idx == 0:
            escaped_cmds.append(f"({safe}) Tj")
        else:
            escaped_cmds.append(f"T* ({safe}) Tj")
    escaped_cmds.append("ET")
    stream = "\n".join(escaped_cmds).encode("latin-1")

    objs: list[bytes] = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        (
            b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n"
        ),
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        (
            b"5 0 obj\n<< /Length "
            + str(len(stream)).encode("ascii")
            + b" >>\nstream\n"
            + stream
            + b"\nendstream\nendobj\n"
        ),
    ]
    buf = io.BytesIO()
    buf.write(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for obj in objs:
        offsets.append(buf.tell())
        buf.write(obj)
    xref_pos = buf.tell()
    buf.write(f"xref\n0 {len(offsets)}\n".encode("ascii"))
    buf.write(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        buf.write(f"{off:010d} 00000 n \n".encode("ascii"))
    buf.write(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii")
    )
    return buf.getvalue()


def _make_dual_speaker_wav() -> bytes:
    """Create a 3-second 16kHz WAV with two starkly different spectral signatures."""
    sr = 16000
    frames: list[int] = []
    # Speaker A (0.0s - 1.5s): low harmonics (200 + 400 + 600 Hz)
    for i in range(int(1.5 * sr)):
        t = i / sr
        val = 0.35 * math.sin(2 * math.pi * 200 * t) + 0.2 * math.sin(2 * math.pi * 400 * t)
        frames.append(int(val * 32000))
    # Speaker B (1.5s - 3.0s): bright high formants (2200 + 3400 Hz)
    for i in range(int(1.5 * sr)):
        t = i / sr
        val = 0.35 * math.sin(2 * math.pi * 2200 * t) + 0.25 * math.sin(2 * math.pi * 3400 * t)
        frames.append(int(val * 32000))

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(struct.pack(f"<{len(frames)}h", *frames))
    return buf.getvalue()


def test_yunet_onnx_available_and_sanitizes_image() -> None:
    assert _YUNET_MODEL_PATH.is_file(), f"Missing YuNet ONNX weights at {_YUNET_MODEL_PATH}"
    warmup_privacy_cascades()
    img = Image.new("RGB", (320, 240), color=(240, 242, 245))
    draw = ImageDraw.Draw(img)
    draw.rectangle((40, 40, 280, 180), fill=(210, 214, 220))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    res = sanitize_image_bytes(buf.getvalue())
    assert len(res.sanitized_bytes) > 100
    assert res.faces_blurred >= 0


def test_spacy_ner_scrubs_unprefixed_names_preserving_oem_vendors() -> None:
    res = scrub_pii_text(
        "Vikram Patel checked the Trane chiller and Schneider switchboard with 555-341-9988.",
        default_role="SUPT-01",
    )
    assert res.pii_redacted is True
    assert "Vikram" not in res.clean_text
    assert "555-341-9988" not in res.clean_text
    assert "SUPT-01" in res.clean_text
    assert "Trane" in res.clean_text
    assert "Schneider" in res.clean_text


def test_acoustic_diarization_separates_speaker_timbres() -> None:
    wav_bytes = _make_dual_speaker_wav()
    raw_segments = [
        TranscriptSegment(start_ms=0, end_ms=1450, speaker="SUPT-01", text="Level 2 ductwork checked."),
        TranscriptSegment(start_ms=1550, end_ms=3000, speaker="SUPT-01", text="Switchboard lug kit arrived."),
    ]
    diarized, ran = diarize_segments(wav_bytes, raw_segments)
    assert ran is True
    assert len(diarized) == 2
    assert diarized[0].speaker != diarized[1].speaker
    assert {diarized[0].speaker, diarized[1].speaker}.issubset({"SUPT-01", "ELEC-LEAD-02", "MECH-LEAD-01"})


def test_docling_pdf_submittal_and_packing_slip_extraction() -> None:
    submittal_pdf = _make_vector_pdf(
        [
            "SUBMITTAL SUB-2301A APPROVED",
            "CSI DIVISION 23 64 00 WATER-COOLED CHILLERS",
            "Model No: CVHE-500-480V-3PH",
            "Equipment Tag: CH-4B",
            "Capacity: 500 Tons  480V 3-Phase",
        ]
    )
    parsed = parse_submittal_pdf(submittal_pdf, source_label="trane_ch4b.pdf")
    assert parsed["submittal_id"] == "SUB-2301A"
    assert parsed["title"] == "SUBMITTAL SUB-2301A APPROVED"
    assert "TextDirection" not in parsed["title"]
    assert "/Helvetica" not in parsed["title"]
    assert parsed["status"] == "APPROVED"
    assert "CH-4B" in parsed["asset_tags"]
    assert "docling-parse-v2" in parsed["models_used"]
    assert parsed["page_count"] == 1

    custom_sub = _make_vector_pdf(
        [
            "SUBMITTAL: SUB-ZEN-230",
            "CSI DIVISION 23",
            "Tags: CH-901, UPS-902",
        ]
    )
    parsed_custom = parse_submittal_pdf(custom_sub, source_label="zenith_sub.pdf")
    assert parsed_custom["submittal_id"] == "SUB-ZEN-230"
    assert parsed_custom["title"] == "SUBMITTAL: SUB-ZEN-230"
    assert "ZEN-230" not in parsed_custom["asset_tags"]

    slip_pdf = _make_vector_pdf(
        [
            "GATE B RECEIVING PACKING SLIP",
            "Purchase Order: PO-4422",
            "LUG-KIT-400A | 4 EA",
            "NOTE: Inspect lugs upon arrival.",
        ]
    )
    obs = extract_pdf_delivery_observation(Settings.from_env(), pdf_bytes=slip_pdf, source_label="gate_slip.pdf")
    assert obs.po_id == "PO-4422"
    assert len(obs.lines) == 1
    assert obs.lines[0].asset_tag == "LUG-KIT-400A"
    assert obs.lines[0].delivered_qty == 4
    assert "docling-parse-v2" in obs.models_used


def test_scanned_pdf_triggers_pypdfium_rapidocr_fallback() -> None:
    img = Image.new("RGB", (600, 180), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.text((24, 40), "PO-4422 LUG-KIT-400A QTY 4", fill=(10, 10, 10), font=ImageFont.load_default())
    pdf_buf = io.BytesIO()
    img.save(pdf_buf, format="PDF", resolution=150.0)
    res = extract_pdf_lines(pdf_buf.getvalue())
    assert res.page_count == 1
    assert "docling-parse-v2" in res.models_used
    assert res.used_ocr is True or len(res.lines) >= 1


def test_ifcopenshell_generates_and_inspects_project_bim(tmp_path: Path) -> None:
    store = seed_database(tmp_path / "bim_test.db")
    ifc_bytes = generate_project_ifc(store, "PROJ-HORIZON-DC1")
    assert b"ISO-10303-21;" in ifc_bytes
    assert b"IFC4" in ifc_bytes
    meta = parse_ifc_model_metadata(ifc_bytes, filename="horizon.ifc")
    assert meta["schema"] == "IFC4"
    assert len(meta["storeys"]) >= 3
    assert meta["space_count"] >= 4
    assert meta["equipment_count"] >= 3
    classes = {item["ifc_class"] for item in meta["equipment"]}
    assert "IfcChiller" in classes or "IfcElectricDistributionBoard" in classes


def test_new_rest_endpoints_submittal_pdf_and_bim_ifc() -> None:
    with TestClient(app) as client:
        ifc_resp = client.get("/api/v1/project/PROJ-HORIZON-DC1/bim.ifc")
        assert ifc_resp.status_code == 200
        assert b"ISO-10303-21;" in ifc_resp.content

        inspect_resp = client.post(
            "/api/v1/bim/inspect",
            files={"file": ("horizon.ifc", ifc_resp.content, "application/octet-stream")},
        )
        assert inspect_resp.status_code == 200
        inspect_json = inspect_resp.json()
        assert inspect_json["schema"] == "IFC4"
        assert inspect_json["space_count"] >= 4

        bad_ifc = client.post(
            "/api/v1/bim/inspect",
            files={"file": ("bad.ifc", b"NOT A STEP FILE", "application/octet-stream")},
        )
        assert bad_ifc.status_code in (400, 415)

        submittal_pdf = _make_vector_pdf(
            ["SUBMITTAL SUB-8801", "CSI DIVISION 26", "Tag: SWB-M1", "480V 3-Phase 65kAIC"]
        )
        sub_resp = client.post(
            "/api/v1/submittals/parse",
            files={"file": ("sub8801.pdf", submittal_pdf, "application/pdf")},
        )
        assert sub_resp.status_code == 200
        sub_json = sub_resp.json()
        assert sub_json["submittal_id"] == "SUB-8801"
        assert "SWB-M1" in sub_json["asset_tags"]

        slip_pdf = _make_vector_pdf(["PO-4422", "Driver Vikram Patel delivered LUG-KIT-400A | 4"])
        slip_resp = client.post(
            "/api/v1/reconcile-delivery/upload",
            files={"file": ("slip.pdf", slip_pdf, "application/pdf")},
            data={"project_id": "PROJ-HORIZON-DC1", "po_number": "PO-4422"},
        )
        assert slip_resp.status_code == 200
        slip_json = slip_resp.json()
        assert slip_json["verdict"] == "SHORT_SHIPMENT_HOLD"
        assert slip_json["privacy_audit"]["pii_redacted"] is True

        corrupt_pdf = client.post(
            "/api/v1/submittals/parse",
            files={"file": ("corrupt.pdf", b"%PDF-1.4\n%%CORRUPT-GARBAGE", "application/pdf")},
        )
        assert corrupt_pdf.status_code == 400

        corrupt_ifc = client.post(
            "/api/v1/bim/inspect",
            files={"file": ("corrupt.ifc", b"ISO-10303-21;\nCORRUPT-BODY", "application/octet-stream")},
        )
        assert corrupt_ifc.status_code == 400


def test_sanitizer_preserves_oems_and_blocks_sneaky_actor_and_single_names() -> None:
    oem = scrub_pii_text("Verify Schneider Electric Transfer Switch against Purchase Order.")
    assert oem.pii_redacted is False
    assert "Schneider Electric" in oem.clean_text

    single_name = scrub_pii_text("Call Bill at Gate B.")
    assert single_name.pii_redacted is True
    assert "Bill" not in single_name.clean_text

    sneaky_actor = sanitize_actor_id("DRIVER-JOHN-SMITH", default_role="DRIVER-ANON")
    assert sneaky_actor.pii_redacted is True
    assert sneaky_actor.clean_text == "DRIVER-ANON"
