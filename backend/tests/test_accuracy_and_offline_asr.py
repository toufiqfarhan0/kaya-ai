"""Tests for OCR hardening (CLAHE, rotation, confusables, QR), offline faster-whisper ASR, and stress accuracy."""

from __future__ import annotations

import base64
import io

import numpy as np
import pytest
from PIL import Image, ImageDraw

from app.config import DATA_DIR, Settings
from app.engine.entity_linker import link_equipment_candidates, serials_ocr_equivalent
from app.engine.spatial_checker import EquipmentObservation, verify_equipment
from app.extractors import vision_extractor
from app.extractors.audio_extractor import _validate_wav_bytes, extract_audio_observation
from app.service import SiteLensService


def _img_to_b64(img: Image.Image) -> str:
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def test_ocr_confusable_linker_applies_penalty_and_escalates_on_conflict(
    sitelens_service: SiteLensService,
) -> None:
    assert serials_ocr_equivalent("U26KO48l2", "U26K04812") is True
    assert serials_ocr_equivalent("WRONG99999", "U26K04812") is False

    po_lines = sitelens_service.store.get_po_lines("PROJ-HORIZON-DC1")
    cands = link_equipment_candidates(po_lines, serial="U26KO48l2", ocr_quality=0.95)
    assert len(cands) == 1
    assert cands[0].po_line["asset_tag"] == "CH-4B"
    assert cands[0].match_reason == "OCR_CONFUSABLE_SERIAL"
    assert cands[0].confusable_detail == "U26KO48L2 -> U26K04812"
    assert cands[0].score == round(0.98 * 0.95 - 0.04, 4)

    # Full spatial verification should NOT raise SERIAL_MISMATCH on normalized confusable serial
    obs = EquipmentObservation(
        source_label="confusable_plate.png",
        asset_tag="CH-4B",
        serial="U26KO48l2",
        model="Trane CGAM-120",
        observed_zone_id="L3-PLANT-302",
        observed_voltage="480V",
        ocr_quality=0.95,
        ocr_bboxes=["bbox [0,0,10,10]: 'S/N U26KO48l2'"],
        models_used=["rapidocr-en-v4"],
        input_tokens=0,
        output_tokens=0,
        faces_blurred=0,
        plates_blurred=0,
        mode="local",
    )
    resp = verify_equipment(
        sitelens_service.store,
        project_id="PROJ-HORIZON-DC1",
        observation=obs,
        latency_ms=4,
    )
    assert resp.verdict == "WRONG_LOCATION_CRITICAL"
    assert all(d.code != "SERIAL_MISMATCH" for d in resp.discrepancies)
    assert any("OCR confusable normalized" in c.ref for c in resp.citations)

    # Multi-candidate confusable conflict must return both rows so the caller escalates
    fake_rows = [
        {"id": 1, "asset_tag": "LP-2B", "serial": "", "model": "X", "sku": "S1"},
        {"id": 2, "asset_tag": "LP-28", "serial": "", "model": "X", "sku": "S2"},
    ]
    tie_cands = link_equipment_candidates(fake_rows, asset_tag="LP-28")
    assert len(tie_cands) == 1  # exact LP-28 wins over confusable
    ambig_rows = [
        {"id": 1, "asset_tag": "TAG-1O0", "serial": "", "model": "X", "sku": "S1"},
        {"id": 2, "asset_tag": "TAG-10O", "serial": "", "model": "X", "sku": "S2"},
    ]
    ambig_cands = link_equipment_candidates(ambig_rows, asset_tag="TAG-100")
    assert len(ambig_cands) == 2


def test_clahe_and_90_deg_rotation_fallback_recovers_ch4b(
    sitelens_service: SiteLensService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    rotated = Image.open(DATA_DIR / "fixtures" / "ch4b_room302.png").rotate(-90, expand=True)
    resp = sitelens_service.verify_site_equipment(
        project_id="PROJ-HORIZON-DC1",
        image_path_or_b64=_img_to_b64(rotated),
    )
    assert resp.verdict == "WRONG_LOCATION_CRITICAL"
    assert resp.matched_entities[0]["asset_tag"] == "CH-4B"

    gen_arr = np.array(Image.open(DATA_DIR / "fixtures" / "gen01_yard.png").convert("RGB"), dtype=np.float32)
    dark_arr = np.clip(22.0 + (gen_arr / 255.0) * 32.0, 0, 255).astype(np.uint8)
    resp_dark = sitelens_service.verify_site_equipment(
        project_id="PROJ-HORIZON-DC1",
        image_path_or_b64=_img_to_b64(Image.fromarray(dark_arr)),
    )
    assert resp_dark.verdict == "VERIFIED_MATCH"
    assert resp_dark.matched_entities[0]["asset_tag"] == "GEN-01"

    # Explicitly exercise fallback path when pass-1 raw 0deg read fails on noisy/tilted capture
    orig_array_fn = vision_extractor._run_rapidocr_array
    calls = {"n": 0}

    def _force_fallback(arr: np.ndarray) -> tuple[list[str], list[str], float]:
        calls["n"] += 1
        if calls["n"] == 1:
            return [], [], 0.0
        return orig_array_fn(arr)

    monkeypatch.setattr(vision_extractor, "_run_rapidocr_array", _force_fallback)
    resp_fb = sitelens_service.verify_site_equipment(
        project_id="PROJ-HORIZON-DC1",
        image_path_or_b64=_img_to_b64(rotated),
    )
    assert resp_fb.verdict == "WRONG_LOCATION_CRITICAL"
    assert resp_fb.matched_entities[0]["asset_tag"] == "CH-4B"
    assert "opencv-clahe-rot-v1" in resp_fb.telemetry.models_used


def test_qr_fast_path_recovers_tagged_equipment(
    sitelens_service: SiteLensService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    blank = Image.new("RGB", (240, 120), (245, 245, 245))
    ImageDraw.Draw(blank).text((12, 12), "QR TAG ONLY", fill=(20, 20, 20))

    monkeypatch.setattr(
        vision_extractor,
        "_detect_qr_payload",
        lambda _raw: "TAG: CH-4B | SERIAL: U26K04812 | ZONE: L3-PLANT-302 | 480V",
    )
    resp = sitelens_service.verify_site_equipment(
        project_id="PROJ-HORIZON-DC1",
        image_path_or_b64=_img_to_b64(blank),
    )
    assert resp.verdict == "WRONG_LOCATION_CRITICAL"
    assert resp.confidence >= 0.90
    assert "opencv-qr-v1" in resp.telemetry.models_used
    assert any("QRCodeDetector decoded" in c.ref for c in resp.citations)


def test_offline_faster_whisper_transcribes_raw_wav_without_sidecar(
    sitelens_service: SiteLensService,
) -> None:
    assert _validate_wav_bytes(b"ID3\x04\x00\x00dummy_mp3") == "mp3"
    assert _validate_wav_bytes(b"\x00\x00\x00\x18ftypM4A ") == "mp4"

    raw_wav = (DATA_DIR / "fixtures" / "sitewalk_memo.wav").read_bytes()
    b64 = "data:audio/wav;base64," + base64.b64encode(raw_wav).decode("ascii")
    obs = extract_audio_observation(
        Settings(
            mode="local",
            gemini_api_key=None,
            gemini_vision_model="gemini-3.5-flash-lite",
            gemini_audio_model="gemini-3.5-flash-lite",
            db_path=sitelens_service.settings.db_path,
            data_dir=DATA_DIR,
        ),
        audio_path_or_b64=b64,
    )
    assert "faster-whisper-tiny.en" in obs.models_used
    assert len(obs.segments) >= 2

    resp = sitelens_service.process_site_walk_audio(
        project_id="PROJ-HORIZON-DC1",
        audio_path_or_b64=b64,
        speaker_role="SUPT-01",
    )
    assert resp.verdict == "CONTAINS_AMBIGUITIES_REVIEW"
    assert resp.needs_human_review is True
    assert any(d.code == "SCHEDULE_SLIP_REPORTED" for d in resp.discrepancies)
