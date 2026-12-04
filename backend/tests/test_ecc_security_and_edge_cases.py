"""ECC security, privacy, edge-case, MCP tool, and unseen-input verification tests."""

from __future__ import annotations

import base64
import json
from pathlib import Path
from typing import Any

import cv2
import jsonschema
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app import mcp_server
from app.config import DATA_DIR, REPO_ROOT, Settings
from app.db.benchmark import run_benchmark
from app.db.seed import seed_database
from app.engine.delivery_reconciler import DeliveredSlipLine, DeliveryObservation, reconcile_delivery
from app.engine.sitewalk_mapper import AudioObservation, TranscriptSegment, map_site_walk
from app.engine.spatial_checker import EquipmentObservation, _norm_voltage, verify_equipment
from app.engine.warehouse_locator import locate_warehouse_material
from app.extractors.vision_extractor import _VOLT_RE
from app.main import create_app
from app.privacy.sanitizer import _blur_region, sanitize_actor_id, sanitize_image_bytes, scrub_pii_text
from app.service import SiteLensService


def _make_settings(db_file: Path, *, api_key: str | None = None, rpm: int = 120) -> Settings:
    return Settings(
        mode="local",
        gemini_api_key=None,
        gemini_vision_model="gemini-3.5-flash-lite",
        gemini_audio_model="gemini-3.5-flash-lite",
        db_path=db_file,
        data_dir=DATA_DIR,
        api_key=api_key,
        rate_limit_rpm=rpm,
    )


def test_opencv_haar_cascade_available_and_blur_region_modifies_pixels() -> None:
    classifier_cls = getattr(cv2, "CascadeClassifier", None)
    data_mod = getattr(cv2, "data", None)
    cascade_dir = getattr(data_mod, "haarcascades", "") if data_mod is not None else ""
    face_xml = Path(cascade_dir) / "haarcascade_frontalface_default.xml" if cascade_dir else None

    assert classifier_cls is not None
    assert face_xml is not None and face_xml.is_file()
    cascade = classifier_cls(str(face_xml))
    assert not cascade.empty()

    # Verify ROI blur alters high-frequency pixels inside target box cleanly
    img = np.zeros((120, 120, 3), dtype=np.uint8)
    img[30:90, 30:90] = 255
    img[40:50, 40:80] = 0
    before = img[30:90, 30:90].copy()
    _blur_region(img, 30, 30, 60, 60)
    assert not np.array_equal(img[30:90, 30:90], before)

    # Corrupted image bytes must raise clear ValueError
    with pytest.raises(ValueError, match="Empty image"):
        sanitize_image_bytes(b"")
    with pytest.raises(ValueError, match="Unsupported or corrupted"):
        sanitize_image_bytes(b"not-a-valid-png")


def test_pii_sanitizer_handles_unprefixed_names_indian_phones_and_role_guards() -> None:
    # Unprefixed actor IDs must collapse to synthetic role IDs and set pii_redacted=True
    actor_plain = sanitize_actor_id("Rajesh Patel", default_role="DRIVER-ANON")
    assert actor_plain.clean_text == "DRIVER-ANON"
    assert actor_plain.pii_redacted is True

    actor_role = sanitize_actor_id("PM Jane Smith", default_role="PM-01")
    assert actor_role.clean_text == "PM-01"
    assert actor_role.pii_redacted is True

    # Already synthetic actor ID passes through unredacted
    actor_synth = sanitize_actor_id("SUPT-04", default_role="SUPT-01")
    assert actor_synth.clean_text == "SUPT-04"
    assert actor_synth.pii_redacted is False

    # Case-insensitive role prefix MUST NOT swallow lowercase common verbs ("Driver checked in")
    driver_note = scrub_pii_text("Driver checked in at Gate B with +91-98765-43210.", default_role="DRIVER-ANON")
    assert "checked in" in driver_note.clean_text
    assert "+91-98765-43210" not in driver_note.clean_text
    assert "[REDACTED-PHONE]" in driver_note.clean_text
    assert driver_note.pii_redacted is True

    # Context-based two-word person names scrubbed without leaking name
    ctx = scrub_pii_text("Call Rajesh Patel after PM Jane Smith approved.", default_role="SUPT-01")
    assert "Rajesh Patel" not in ctx.clean_text
    assert "Jane Smith" not in ctx.clean_text
    assert ctx.pii_redacted is True


def test_voltage_normalization_strips_phase_suffix_no_false_spec_mismatch(
    tmp_path: Path, response_schema: dict[str, Any]
) -> None:
    assert _norm_voltage("480V 3-PHASE") == "480"
    assert _norm_voltage("480V / 3PH") == "480"
    assert _norm_voltage("480 VAC") == "480"
    assert _norm_voltage("208/120V 3-Phase") == "208/120"

    gv = _VOLT_RE.search("480V 3-PHASE")
    assert gv is not None and gv.group(1).replace(" ", "").upper() == "480V"

    db_file = tmp_path / "volt.db"
    store = seed_database(db_file, DATA_DIR)
    obs = EquipmentObservation(
        source_label="unseen_480v_3ph.png",
        asset_tag="GEN-01",
        serial="CAT32G77410",
        model="Caterpillar C32 1000kW",
        observed_zone_id="YARD-PAD-01",
        observed_voltage="480V 3-PHASE",
        ocr_quality=0.92,
        ocr_bboxes=["TAG GEN-01 | 480V 3-PHASE | Driver checked in"],
        models_used=["gemini-3.5-flash-lite"],
        input_tokens=10,
        output_tokens=10,
        faces_blurred=0,
        plates_blurred=0,
        mode="hybrid",
    )
    res = verify_equipment(store, project_id="PROJ-HORIZON-DC1", observation=obs, latency_ms=12)
    jsonschema.validate(instance=res.model_dump(), schema=response_schema)
    assert res.verdict == "VERIFIED_MATCH"
    assert res.privacy_audit.pii_redacted is False


def test_locate_material_enriches_coords_and_scrubs_query_pii(tmp_path: Path, response_schema: dict[str, Any]) -> None:
    db_file = tmp_path / "locate.db"
    store = seed_database(db_file, DATA_DIR)

    res = locate_warehouse_material(store, project_id="PROJ-HORIZON-DC1", query="SWB-M1")
    jsonschema.validate(instance=res.model_dump(), schema=response_schema)
    assert res.verdict == "LOCATED"
    assert res.privacy_audit.pii_redacted is False
    entity = res.matched_entities[0]
    assert "storage_coords" in entity
    assert "target_coords" in entity
    assert str(entity["storage_coords"]["svg_file"]).startswith("floorplans/")
    assert not str(entity["storage_coords"]["svg_file"]).startswith("floorplans/floorplans/")
    assert not str(entity["target_coords"]["svg_file"]).startswith("floorplans/floorplans/")
    assert any(c.source_type == "drawing" for c in res.citations)

    pii_query = locate_warehouse_material(
        store,
        project_id="PROJ-HORIZON-DC1",
        query="Call Rajesh Patel about UNKNOWN-99",
    )
    assert pii_query.verdict == "UNMATCHED_FLAG"
    assert pii_query.privacy_audit.pii_redacted is True
    assert "Rajesh Patel" not in pii_query.summary
    assert "Rajesh Patel" not in pii_query.handoff_reason


def test_invalid_wav_rejected_with_400_and_api_key_rate_limit_work(tmp_path: Path) -> None:
    db_file = tmp_path / "sec.db"
    seed_database(db_file, DATA_DIR)

    # First test WAV magic-byte rejection + valid WAV acceptance
    app = create_app(_make_settings(db_file))
    client = TestClient(app)

    bad_wav = client.post(
        "/api/v1/process-site-walk/upload",
        files={"file": ("evil.wav", b"MZ\x90\x00not-a-wave-header", "audio/wav")},
        data={"project_id": "PROJ-HORIZON-DC1"},
    )
    assert bad_wav.status_code == 400
    assert "RIFF/WAVE" in bad_wav.json()["detail"]

    bad_b64_wav = client.post(
        "/api/v1/process-site-walk",
        json={
            "project_id": "PROJ-HORIZON-DC1",
            "audio_path_or_b64": base64.b64encode(b"MZ_FAKE_EXECUTABLE").decode("ascii"),
        },
    )
    assert bad_b64_wav.status_code == 400

    valid_wav = (DATA_DIR / "fixtures" / "sitewalk_memo.wav").read_bytes()
    good_wav = client.post(
        "/api/v1/process-site-walk/upload",
        files={"file": ("sitewalk_memo.wav", valid_wav, "audio/wav")},
        data={"project_id": "PROJ-HORIZON-DC1", "speaker_role": "PM Jane Smith"},
    )
    assert good_wav.status_code == 200
    assert good_wav.json()["privacy_audit"]["synthetic_actor_id"] == "SUPT-01"
    assert "Jane Smith" not in good_wav.text

    # Conflict 409 on cross-project ID collision must NOT leak foreign project ID
    conflict = client.post(
        "/api/v1/projects/import",
        json={
            "project_id": "PROJ-CONFLICT-01",
            "name": "Collision Probe",
            "zones": [{"zone_id": "YARD-PAD-01", "name": "Dup Zone"}],
            "po_lines": [
                {"po_id": "PO-X", "asset_tag": "TAG-X", "description": "Test", "expected_zone_id": "YARD-PAD-01"}
            ],
        },
    )
    assert conflict.status_code == 409
    assert "PROJ-HORIZON-DC1" not in conflict.json()["detail"]

    # Optional Bearer API key + GET overview protection + rate limiting
    guarded_app = create_app(_make_settings(db_file, api_key="secret-site-token", rpm=3))
    guarded = TestClient(guarded_app)
    assert guarded.get("/api/v1/health").status_code == 200
    assert guarded.get("/api/v1/project/PROJ-HORIZON-DC1/overview").status_code == 401
    assert guarded.post("/api/v1/demo/gen01_verified").status_code == 401
    ok_get = guarded.get(
        "/api/v1/project/PROJ-HORIZON-DC1/overview",
        headers={"Authorization": "Bearer secret-site-token"},
    )
    assert ok_get.status_code == 200
    ok_auth = guarded.post(
        "/api/v1/demo/sitewalk_audio",
        headers={"Authorization": "Bearer secret-site-token"},
    )
    assert ok_auth.status_code == 200
    assert (
        guarded.post(
            "/api/v1/demo/sitewalk_audio",
            headers={"Authorization": "Bearer secret-site-token"},
        ).status_code
        == 200
    )
    # 4th counted non-health request within 60s exceeds rpm=3 (overview + 2 locate/walk = 3)
    limited = guarded.post(
        "/api/v1/demo/sitewalk_audio",
        headers={"Authorization": "Bearer secret-site-token"},
    )
    assert limited.status_code == 429
    assert limited.headers.get("X-Content-Type-Options") == "nosniff"


def test_sitewalk_stopwords_delivery_pii_and_inprocess_mcp_tools(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, response_schema: dict[str, Any]
) -> None:
    db_file = tmp_path / "mcp_inproc.db"
    store = seed_database(db_file, DATA_DIR)
    svc = SiteLensService(settings=_make_settings(db_file), store=store)
    monkeypatch.setattr(mcp_server, "_service", svc)

    # Stopwords in transcript must not trigger bogus multi-PO ambiguity
    obs = AudioObservation(
        source_label="clean_note.json",
        segments=[
            TranscriptSegment(start_ms=0, end_ms=4000, speaker="Rajesh Patel", text="Status update area level check.")
        ],
        models_used=["local-wav-stt-v1"],
        input_tokens=0,
        output_tokens=0,
        mode="local",
    )
    sw = map_site_walk(store, project_id="PROJ-HORIZON-DC1", observation=obs, speaker_role="SUPT-01", latency_ms=2)
    assert sw.verdict == "NO_SYSTEM_ENTITIES_FOUND"
    assert "Rajesh Patel" not in sw.model_dump_json()

    # Delivery reconciler scrubs OCR lines and unprefixed driver name
    deliv = reconcile_delivery(
        store,
        project_id="PROJ-HORIZON-DC1",
        observation=DeliveryObservation(
            source_label="slip.png",
            po_id="PO-4422",
            driver_id="Rajesh Patel",
            lines=[DeliveredSlipLine(sku="HV-CABLE-500MCM", asset_tag="LUG-KIT-400A", delivered_qty=4)],
            ocr_quality=0.9,
            ocr_bboxes=["Signed by Rajesh Patel"],
            models_used=["rapidocr-en-v4"],
            input_tokens=0,
            output_tokens=0,
            faces_blurred=0,
            plates_blurred=0,
            mode="local",
        ),
        latency_ms=3,
    )
    assert deliv.privacy_audit.synthetic_actor_id == "DRIVER-ANON"
    assert deliv.privacy_audit.pii_redacted is True
    assert "Rajesh Patel" not in deliv.model_dump_json()

    # In-process calls across all 6 MCP tools
    projects = mcp_server.list_projects()
    assert any(p["project_id"] == "PROJ-HORIZON-DC1" for p in projects)

    res_verify = mcp_server.verify_site_equipment("PROJ-HORIZON-DC1", str(DATA_DIR / "fixtures" / "ch4b_room302.png"))
    jsonschema.validate(instance=res_verify, schema=response_schema)
    assert res_verify["verdict"] == "WRONG_LOCATION_CRITICAL"

    res_deliv = mcp_server.reconcile_gate_delivery(
        "PROJ-HORIZON-DC1",
        str(DATA_DIR / "fixtures" / "po4422_slip_short.png"),
        "PO-4422",
        "PM Jane Smith",
    )
    jsonschema.validate(instance=res_deliv, schema=response_schema)
    assert res_deliv["privacy_audit"]["synthetic_actor_id"] == "DRIVER-ANON"

    res_walk = mcp_server.process_site_walk_audio(
        "PROJ-HORIZON-DC1",
        json.dumps(
            [
                {
                    "start_ms": 0,
                    "end_ms": 3000,
                    "speaker": "SUPT-01",
                    "text": "Schneider panel on Level 2 missing lug kit.",
                }
            ]
        ),
    )
    jsonschema.validate(instance=res_walk, schema=response_schema)
    assert res_walk["verdict"] == "CONTAINS_AMBIGUITIES_REVIEW"
    hid = res_walk["handoff_id"]
    cand_id = res_walk["candidates"][0]["entity_id"]

    res_handoff = mcp_server.resolve_human_handoff(
        handoff_id=hid,
        selected_entity_id=cand_id,
        decision="CONFIRM_ACTION",
        idempotency_key="mcp-inproc-key-1",
        reviewer_role="PM Jane Smith",
        notes="Call Rajesh Patel to confirm",
    )
    jsonschema.validate(instance=res_handoff, schema=response_schema)
    assert res_handoff["verdict"] == "HANDOFF_RESOLVED"
    assert res_handoff["privacy_audit"]["synthetic_actor_id"] == "PM-01"
    assert res_handoff["privacy_audit"]["pii_redacted"] is True

    res_loc = mcp_server.locate_material("PROJ-HORIZON-DC1", "CH-4B")
    assert res_loc["verdict"] == "LOCATED"

    # Error boundary produces valid SiteLensResponse payload
    err_res = mcp_server.verify_site_equipment("PROJ-HORIZON-DC1", str(REPO_ROOT / ".env"))
    assert err_res["status"] == "ERROR"

    # Relative DB path resolves against REPO_ROOT cleanly
    monkeypatch.setenv("SITELENS_DB_PATH", "data/sitelens.db")
    rel_settings = Settings.from_env()
    assert rel_settings.db_path == (REPO_ROOT / "data/sitelens.db").resolve()


def test_benchmark_runner_passes_all_scenarios() -> None:
    report = run_benchmark(mode="local")
    assert report["passed"] == report["total"] == 7
