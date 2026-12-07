"""Comprehensive tests for Track 02 Backend Upgrades."""

from __future__ import annotations

import base64
import io
import json
import sqlite3
from pathlib import Path
from typing import Any

import jsonschema
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pydantic import ValidationError

from app import mcp_server
from app.config import DATA_DIR, Settings
from app.db.seed import seed_database
from app.engine.delivery_reconciler import DeliveredSlipLine, DeliveryObservation, reconcile_delivery
from app.engine.sitewalk_mapper import AudioObservation, TranscriptSegment, map_site_walk
from app.engine.spatial_checker import EquipmentObservation, resolve_zone_id, verify_equipment
from app.engine.warehouse_locator import locate_warehouse_material, resolve_handoff_action
from app.engine.zone_context import build_zone_context
from app.extractors.audio_extractor import _validate_wav_bytes, extract_audio_observation
from app.extractors.vision_extractor import is_ocr_ready, warmup_vision_models
from app.main import _detect_image_mime, create_app
from app.models.schemas import ProjectImportRequest, ResolveHandoffRequest
from app.service import SiteLensService


def _settings(db_file: Path, *, rpm: int = 120) -> Settings:
    return Settings(
        mode="local",
        gemini_api_key=None,
        gemini_vision_model="gemini-3.5-flash-lite",
        gemini_audio_model="gemini-3.5-flash-lite",
        db_path=db_file,
        data_dir=DATA_DIR,
        rate_limit_rpm=rpm,
    )


def test_byod_import_validation_rejects_duplicates_and_bad_refs() -> None:
    base_zone = {"zone_id": "Z-01", "name": "Bay 1"}
    base_po = {
        "po_id": "PO-1",
        "line_number": 1,
        "asset_tag": "TAG-1",
        "description": "Pump",
        "expected_zone_id": "Z-01",
    }

    with pytest.raises(ValidationError, match="Duplicate zone_id"):
        ProjectImportRequest(
            project_id="BYOD-01",
            name="Test",
            zones=[base_zone, base_zone],
            po_lines=[base_po],
        )

    with pytest.raises(ValidationError, match="Duplicate PO line"):
        ProjectImportRequest(
            project_id="BYOD-01",
            name="Test",
            zones=[base_zone],
            po_lines=[base_po, base_po],
        )

    with pytest.raises(ValidationError, match="Duplicate activity_id"):
        ProjectImportRequest(
            project_id="BYOD-01",
            name="Test",
            zones=[base_zone],
            po_lines=[base_po],
            schedule=[
                {"activity_id": "A-1", "title": "Install", "zone_id": "Z-01"},
                {"activity_id": "A-1", "title": "Inspect", "zone_id": "Z-01"},
            ],
        )

    with pytest.raises(ValidationError, match="Duplicate inventory_id"):
        ProjectImportRequest(
            project_id="BYOD-01",
            name="Test",
            zones=[base_zone],
            po_lines=[base_po],
            warehouse=[
                {
                    "inventory_id": "INV-1",
                    "asset_tag": "TAG-1",
                    "po_id": "PO-1",
                    "storage_zone_id": "Z-01",
                    "target_zone_id": "Z-01",
                },
                {
                    "inventory_id": "INV-1",
                    "asset_tag": "TAG-1",
                    "po_id": "PO-1",
                    "storage_zone_id": "Z-01",
                    "target_zone_id": "Z-01",
                },
            ],
        )

    with pytest.raises(ValidationError, match="Duplicate submittal_id"):
        ProjectImportRequest(
            project_id="BYOD-01",
            name="Test",
            zones=[base_zone],
            po_lines=[base_po],
            submittals=[
                {"submittal_id": "SUB-1", "title": "Pump Spec"},
                {"submittal_id": "SUB-1", "title": "Pump Spec 2"},
            ],
        )

    with pytest.raises(ValidationError, match="references unknown zone"):
        ProjectImportRequest(
            project_id="BYOD-01",
            name="Test",
            zones=[base_zone],
            po_lines=[{**base_po, "expected_zone_id": "Z-MISSING"}],
        )

    with pytest.raises(ValidationError, match="references unknown submittal"):
        ProjectImportRequest(
            project_id="BYOD-01",
            name="Test",
            zones=[base_zone],
            po_lines=[{**base_po, "submittal_id": "SUB-MISSING"}],
        )

    with pytest.raises(ValidationError, match="previously_received_qty"):
        ProjectImportRequest(
            project_id="BYOD-01",
            name="Test",
            zones=[base_zone],
            po_lines=[{**base_po, "ordered_qty": 2, "previously_received_qty": 5}],
        )


def test_spatial_checker_submittal_specs_byod_zone_and_model_pii_scrub(
    sitelens_service: SiteLensService, response_schema: dict[str, Any]
) -> None:
    # 1. Submittal APPROVED_AS_NOTED + short_circuit_kaic + neutral_lug_kit (SWB-M1 / SUB-2601)
    obs_swb = EquipmentObservation(
        source_label="swb_m1.png",
        asset_tag="SWB-M1",
        serial="SE26M99104",
        model="Square D QED-2 4000A",
        observed_zone_id="L2-ELEC-201",
        observed_voltage="480V",
        ocr_quality=0.96,
        ocr_bboxes=["SWB-M1 480V"],
        models_used=["rapidocr-en-v4"],
        input_tokens=0,
        output_tokens=0,
        faces_blurred=0,
        plates_blurred=0,
        mode="local",
    )
    res_swb = verify_equipment(
        sitelens_service.store, project_id="PROJ-HORIZON-DC1", observation=obs_swb, latency_ms=5
    )
    jsonschema.validate(instance=res_swb.model_dump(), schema=response_schema)
    assert res_swb.verdict == "VERIFIED_MATCH"
    assert res_swb.discrepancies == []
    sub_actions = [a for a in res_swb.recommended_actions if a.action == "VERIFY_SUBMITTAL_REQUIREMENTS"]
    assert len(sub_actions) == 1
    assert sub_actions[0].requires_approval is True
    assert "65 kAIC" in (sub_actions[0].detail or "")
    assert "Copper 400A Required" in (sub_actions[0].detail or "")
    assert res_swb.matched_entities[0]["expected_zone_context"]["zone_id"] == "L2-ELEC-201"
    assert res_swb.matched_entities[0]["observed_zone_context"]["zone_id"] == "L2-ELEC-201"

    # 2. Submittal APPROVED with vibration_isolation, phase, cooling_capacity_tons (CH-3A / SUB-2301)
    obs_ch3a = EquipmentObservation(
        source_label="ch3a.png",
        asset_tag="CH-3A",
        serial="U26K04809",
        model="Trane CGAM-120",
        observed_zone_id="L3-PLANT-302",
        observed_voltage="480V",
        ocr_quality=0.96,
        ocr_bboxes=["CH-3A 480V"],
        models_used=["rapidocr-en-v4"],
        input_tokens=0,
        output_tokens=0,
        faces_blurred=0,
        plates_blurred=0,
        mode="local",
    )
    res_ch3a = verify_equipment(
        sitelens_service.store, project_id="PROJ-HORIZON-DC1", observation=obs_ch3a, latency_ms=5
    )
    assert res_ch3a.verdict == "VERIFIED_MATCH"
    ch_sub_actions = [a for a in res_ch3a.recommended_actions if a.action == "VERIFY_SUBMITTAL_REQUIREMENTS"]
    assert len(ch_sub_actions) == 1
    assert ch_sub_actions[0].requires_approval is False
    assert "Spring Isolators" in (ch_sub_actions[0].detail or "")
    assert "3-Phase" in (ch_sub_actions[0].detail or "")
    assert "120 tons" in (ch_sub_actions[0].detail or "")

    # 3. MODEL_MISMATCH scrubs observation.model PII
    obs_bad_model = EquipmentObservation(
        source_label="bad_model.png",
        asset_tag="CH-3A",
        serial="U26K04809",
        model="Call Rajesh Patel Model-XYZ",
        observed_zone_id="L3-PLANT-302",
        observed_voltage="480V",
        ocr_quality=0.95,
        ocr_bboxes=["CH-3A"],
        models_used=["rapidocr-en-v4"],
        input_tokens=0,
        output_tokens=0,
        faces_blurred=0,
        plates_blurred=0,
        mode="local",
    )
    res_bad = verify_equipment(
        sitelens_service.store, project_id="PROJ-HORIZON-DC1", observation=obs_bad_model, latency_ms=5
    )
    assert res_bad.verdict == "SPEC_MISMATCH"
    assert res_bad.privacy_audit.pii_redacted is True
    assert "Rajesh Patel" not in res_bad.model_dump_json()

    # 4. Dynamic BYOD zone fallback matching (normalized separators & name)
    byod_zones = [{"zone_id": "BAYVIEW-SWGR-01", "name": "Switchgear Bay 1", "sheet": "E-101"}]
    assert resolve_zone_id(byod_zones, "bayview_swgr_01") == "BAYVIEW-SWGR-01"
    assert resolve_zone_id(byod_zones, "Switchgear Bay-1") == "BAYVIEW-SWGR-01"


def test_locate_material_zone_context_po_fallback_and_handoff_followup(
    sitelens_service: SiteLensService, response_schema: dict[str, Any]
) -> None:
    # Direct build_zone_context SQLite grounding invariant
    all_wh = sitelens_service.store.get_warehouse_items("PROJ-HORIZON-DC1")
    all_po = sitelens_service.store.get_po_lines("PROJ-HORIZON-DC1")
    all_sched = sitelens_service.store.get_schedule_activities("PROJ-HORIZON-DC1")
    for zrow in sitelens_service.store.get_zones("PROJ-HORIZON-DC1"):
        zid = str(zrow["zone_id"])
        ctx = build_zone_context(sitelens_service.store, "PROJ-HORIZON-DC1", zid)
        expected_inv = {w["inventory_id"] for w in all_wh if str(w.get("storage_zone_id", "")).upper() == zid.upper()}
        expected_po = {
            (p["po_id"], p["line_number"])
            for p in all_po
            if str(p.get("expected_zone_id", "")).upper() == zid.upper()
        }
        expected_act = {a["activity_id"] for a in all_sched if str(a.get("zone_id", "")).upper() == zid.upper()}
        assert {item["inventory_id"] for item in ctx["staged_here"]} == expected_inv
        assert {(item["po_id"], item["line_number"]) for item in ctx["planned_po_items"]} == expected_po
        assert {item["activity_id"] for item in ctx["schedule_activities"]} == expected_act

    # Staged item includes nearby / target context
    staged = locate_warehouse_material(sitelens_service.store, project_id="PROJ-HORIZON-DC1", query="SWB-M1")
    jsonschema.validate(instance=staged.model_dump(), schema=response_schema)
    ent = staged.matched_entities[0]
    assert "nearby_in_storage_zone" in ent
    assert "zone_schedule_activities" in ent
    assert "sibling_sheet_zones" in ent

    # Unstaged PO line (LP-2A) uses PO/zone fallback cleanly
    po_only = locate_warehouse_material(sitelens_service.store, project_id="PROJ-HORIZON-DC1", query="LP-2A")
    jsonschema.validate(instance=po_only.model_dump(), schema=response_schema)
    assert po_only.verdict == "LOCATED"
    assert po_only.matched_entities[0]["entity_type"] == "po_line"
    assert po_only.matched_entities[0]["target_zone_id"] == "L2-ELEC-201"
    assert po_only.recommended_actions[0].action == "TRACK_DELIVERY_TO_ZONE"

    # Resolve handoff on PO candidate generates follow-up next-step action
    walk = sitelens_service.process_site_walk_audio(
        project_id="PROJ-HORIZON-DC1",
        audio_path_or_b64=str(DATA_DIR / "fixtures" / "sitewalk_memo.wav"),
    )
    assert walk.handoff_id is not None
    resolved = resolve_handoff_action(
        sitelens_service.store,
        ResolveHandoffRequest(
            handoff_id=walk.handoff_id,
            selected_entity_id="PO-4422:1",
            decision="CONFIRM_LOCATION",
            idempotency_key="followup-action-key-1",
        ),
    )
    assert resolved.recommended_actions
    assert resolved.recommended_actions[0].action == "CONFIRM_LOCATION_BEFORE_BOLTING"
    assert resolved.recommended_actions[0].target == "L2-ELEC-201"


def test_delivery_zone_context_and_low_ocr_unexpected_item_escalation(
    sitelens_service: SiteLensService, response_schema: dict[str, Any]
) -> None:
    # Low OCR (<0.85) + WRONG_OR_UNEXPECTED_ITEM escalates to human review with handoff
    obs_low_ocr = DeliveryObservation(
        source_label="blurry_slip.png",
        po_id="PO-4422",
        driver_id="DRIVER-07",
        lines=[
            DeliveredSlipLine(sku="SQD-NQ442L2C-A", asset_tag="LP-2A", delivered_qty=1),
            DeliveredSlipLine(sku="UNREAD-999", asset_tag="GARBAGE-999", delivered_qty=1),
        ],
        ocr_quality=0.84,
        ocr_bboxes=["GARBAGE-999 | 1"],
        models_used=["rapidocr-en-v4"],
        input_tokens=0,
        output_tokens=0,
        faces_blurred=0,
        plates_blurred=0,
        mode="local",
    )
    esc = reconcile_delivery(
        sitelens_service.store, project_id="PROJ-HORIZON-DC1", observation=obs_low_ocr, latency_ms=4
    )
    jsonschema.validate(instance=esc.model_dump(), schema=response_schema)
    assert esc.verdict == "WRONG_ITEM_HOLD"
    assert esc.status == "NEEDS_HUMAN_REVIEW"
    assert esc.needs_human_review is True
    assert esc.handoff_id is not None
    assert len(esc.candidates) >= 1
    lp2a_row = next(m for m in esc.matched_entities if m.get("asset_tag") == "LP-2A")
    assert lp2a_row["receiving_zone_context"]["zone_id"] == "GATE-B-RECEIVING"
    assert lp2a_row["target_zone_context"]["zone_id"] == "L2-ELEC-201"

    # High OCR (>=0.85) + WRONG_OR_UNEXPECTED_ITEM auto-finalizes gate hold
    obs_high_ocr = DeliveryObservation(
        source_label="clear_wrong_slip.png",
        po_id="PO-4422",
        driver_id="DRIVER-07",
        lines=[DeliveredSlipLine(sku="WRONG-SKU", asset_tag="WRONG-999", delivered_qty=1)],
        ocr_quality=0.92,
        ocr_bboxes=["WRONG-999 | 1"],
        models_used=["rapidocr-en-v4"],
        input_tokens=0,
        output_tokens=0,
        faces_blurred=0,
        plates_blurred=0,
        mode="local",
    )
    hold = reconcile_delivery(
        sitelens_service.store, project_id="PROJ-HORIZON-DC1", observation=obs_high_ocr, latency_ms=4
    )
    assert hold.verdict == "WRONG_ITEM_HOLD"
    assert hold.status == "ACTION_REQUIRED"
    assert hold.needs_human_review is False
    assert hold.handoff_id is None


def test_sitewalk_zone_title_keywords_decisions_and_summary_tags(
    sitelens_service: SiteLensService, response_schema: dict[str, Any]
) -> None:
    # Ambiguous summary lists asset tags, NOT composite SQLite IDs like 'PO-4422:1'
    walk = sitelens_service.process_site_walk_audio(
        project_id="PROJ-HORIZON-DC1",
        audio_path_or_b64=str(DATA_DIR / "fixtures" / "sitewalk_memo.wav"),
    )
    assert "PO-4422:1" not in walk.summary
    assert "LP-2A" in walk.summary and "LP-2B" in walk.summary

    # Spoken zone name, activity title, equipment keyword, and field decisions
    obs = AudioObservation(
        source_label="decisions_walk.json",
        segments=[
            TranscriptSegment(
                start_ms=0,
                end_ms=5000,
                speaker="SUPT-01",
                text="Crew in Room 302 decided to hold the 4000A switchboard inspection.",
            ),
            TranscriptSegment(
                start_ms=6000,
                end_ms=11000,
                speaker="PM-01",
                text="Panelboards Termination and Neutral Lugs delayed 2 days; expedite delivery and relocate staging.",
            ),
        ],
        models_used=["local-wav-stt-v1"],
        input_tokens=0,
        output_tokens=0,
        mode="local",
    )
    resp = map_site_walk(
        sitelens_service.store, project_id="PROJ-HORIZON-DC1", observation=obs, speaker_role="SUPT-01", latency_ms=4
    )
    jsonschema.validate(instance=resp.model_dump(), schema=response_schema)
    assert resp.verdict == "ACTIONS_EXTRACTED"
    entity_types = {e["entity_type"] for e in resp.matched_entities}
    assert {"zone", "po_line", "schedule_activity", "field_decision"}.issubset(entity_types)
    action_names = {a.action for a in resp.recommended_actions}
    assert {
        "LOG_FIELD_DECISION",
        "FIELD_HOLD_REQUESTED",
        "FIELD_EXPEDITE_REQUESTED",
        "FIELD_RELOCATE_REQUESTED",
        "PROPOSE_SCHEDULE_UPDATE",
    }.issubset(action_names)


def test_audio_validation_500_slice_and_local_wav_guidance(
    sitelens_service: SiteLensService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Corrupted RIFF/WAVE bytes rejected via wave.open
    with pytest.raises(ValueError, match="Corrupted or unsupported WAV"):
        _validate_wav_bytes(b"RIFF\x24\x00\x00\x00WAVEfmt \x10\x00\x00\x00bad")

    # Inline JSON with >500 items slices to 500 segments
    many = json.dumps(
        [{"start_ms": i, "end_ms": i + 100, "speaker": "SUPT-01", "text": f"Note {i}"} for i in range(600)]
    )
    obs = extract_audio_observation(sitelens_service.settings, audio_path_or_b64=many)
    assert len(obs.segments) == 500

    # Local uploaded WAV without sidecar transcribes offline via faster-whisper
    wav_bytes = (DATA_DIR / "fixtures" / "sitewalk_memo.wav").read_bytes()
    b64_wav = f"data:audio/wav;base64,{base64.b64encode(wav_bytes).decode('ascii')}"
    resp = sitelens_service.process_site_walk_audio(
        project_id="PROJ-HORIZON-DC1",
        audio_path_or_b64=b64_wav,
    )
    assert resp.status == "NEEDS_HUMAN_REVIEW"
    assert resp.verdict == "CONTAINS_AMBIGUITIES_REVIEW"
    assert "faster-whisper-tiny.en" in resp.telemetry.models_used

    # When offline Whisper is disabled, fallback guidance explicitly mentions hybrid mode + GEMINI_API_KEY
    monkeypatch.setenv("SITELENS_DISABLE_WHISPER", "1")
    resp_disabled = sitelens_service.process_site_walk_audio(
        project_id="PROJ-HORIZON-DC1",
        audio_path_or_b64=b64_wav,
    )
    assert resp_disabled.status == "NEEDS_HUMAN_REVIEW"
    assert "hybrid mode" in resp_disabled.summary.lower()
    assert "GEMINI_API_KEY" in (resp_disabled.handoff_reason or "")


def test_main_http_status_codes_lifespan_mime_csp_and_mcp_error_boundary(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, response_schema: dict[str, Any]
) -> None:
    db_file = tmp_path / "api_upgrades.db"
    seed_database(db_file, DATA_DIR)

    # MIME detection preserves real JPEG/PNG/WebP types
    jpeg_buf = io.BytesIO()
    Image.new("RGB", (64, 64), (20, 40, 60)).save(jpeg_buf, format="JPEG")
    assert _detect_image_mime(jpeg_buf.getvalue(), "image/png") == "image/jpeg"

    app = create_app(_settings(db_file, rpm=50))
    with TestClient(app) as client:
        # Health reports ocr_ready boolean (and warmup finishes cleanly)
        assert warmup_vision_models() is True
        assert is_ocr_ready() is True
        health = client.get("/api/v1/health")
        assert health.status_code == 200
        assert health.json()["ocr_ready"] is True

        # Zone context endpoint
        zc = client.get("/api/v1/zone/PROJ-HORIZON-DC1/L2-ELEC-201/context")
        assert zc.status_code == 200
        jsonschema.validate(instance=zc.json(), schema=response_schema)
        assert zc.json()["matched_entities"][0]["zone_id"] == "L2-ELEC-201"

        # 404 on unknown project
        assert client.get("/api/v1/zone/NO-SUCH-PROJ/L2-ELEC-201/context").status_code == 404

        # Fixture CSP header
        fix = client.get("/api/v1/fixtures/ch4b_room302.png")
        assert fix.status_code == 200
        assert "default-src 'none'" in fix.headers.get("content-security-policy", "")
        assert fix.headers.get("x-content-type-options") == "nosniff"

        # 422 strips raw huge 'input'
        bad_import = client.post(
            "/api/v1/projects/import",
            json={"project_id": "X", "name": "HUGE" * 50},
        )
        assert bad_import.status_code == 422
        assert all("input" not in err for err in bad_import.json()["detail"])

        # 400 (invalid selected_entity_id) vs 404 (missing handoff) vs 409 (already resolved)
        walk = client.post(
            "/api/v1/process-site-walk",
            json={
                "project_id": "PROJ-HORIZON-DC1",
                "audio_path_or_b64": str(DATA_DIR / "fixtures" / "sitewalk_memo.wav"),
            },
        )
        assert walk.status_code == 200
        hid = walk.json()["handoff_id"]

        bad_sel = client.post(
            "/api/v1/resolve-handoff",
            json={
                "handoff_id": hid,
                "selected_entity_id": "INVALID-CANDIDATE",
                "decision": "CONFIRM_ACTION",
                "idempotency_key": "k-bad",
            },
        )
        assert bad_sel.status_code == 400

        missing_ho = client.post(
            "/api/v1/resolve-handoff",
            json={
                "handoff_id": "ho_does_not_exist",
                "selected_entity_id": "PO-4422:1",
                "decision": "CONFIRM_ACTION",
                "idempotency_key": "k-404",
            },
        )
        assert missing_ho.status_code == 404

        ok_ho = client.post(
            "/api/v1/resolve-handoff",
            json={
                "handoff_id": hid,
                "selected_entity_id": "PO-4422:1",
                "decision": "CONFIRM_ACTION",
                "idempotency_key": "k-ok-1",
            },
        )
        assert ok_ho.status_code == 200

        dup_ho = client.post(
            "/api/v1/resolve-handoff",
            json={
                "handoff_id": hid,
                "selected_entity_id": "PO-4422:1",
                "decision": "CONFIRM_ACTION",
                "idempotency_key": "k-ok-2",
            },
        )
        assert dup_ho.status_code == 409

        # REJECT_FLAG ("None of these / Flag for PM") succeeds with handoff_id even when candidates exist
        walk2 = client.post(
            "/api/v1/process-site-walk",
            json={
                "project_id": "PROJ-HORIZON-DC1",
                "audio_path_or_b64": str(DATA_DIR / "fixtures" / "sitewalk_memo.wav"),
            },
        )
        assert walk2.status_code == 200
        hid2 = walk2.json()["handoff_id"]
        rej_ho = client.post(
            "/api/v1/resolve-handoff",
            json={
                "handoff_id": hid2,
                "selected_entity_id": hid2,
                "decision": "REJECT_FLAG",
                "idempotency_key": "k-reject-1",
            },
        )
        assert rej_ho.status_code == 200
        assert rej_ho.json()["matched_entities"][0]["decision"] == "REJECT_FLAG"

    # 413 PayloadTooLargeError via small upload cap
    small_app = create_app(_settings(db_file, rpm=50))
    monkeypatch.setattr("app.main.MAX_IMAGE_BYTES", 32)
    monkeypatch.setattr("app.extractors.vision_extractor.MAX_IMAGE_BYTES", 32)
    small_client = TestClient(small_app)
    too_big = small_client.post(
        "/api/v1/verify-equipment/upload",
        files={"file": ("big.png", b"\x89PNG\r\n\x1a\n" + b"0" * 100, "image/png")},
        data={"project_id": "PROJ-HORIZON-DC1"},
    )
    assert too_big.status_code == 413

    # 429 includes Retry-After header
    rl_app = create_app(_settings(db_file, rpm=1))
    rl_client = TestClient(rl_app)
    assert rl_client.get("/api/v1/projects").status_code == 200
    limited = rl_client.get("/api/v1/projects")
    assert limited.status_code == 429
    assert int(limited.headers["Retry-After"]) >= 1

    # 500 safe JSON exception handler hides internal errors
    err_app = create_app(_settings(db_file, rpm=50))

    def _boom() -> list[dict[str, Any]]:
        raise RuntimeError("secret-internal-stack-trace")

    monkeypatch.setattr(err_app.state.service.store, "list_projects", _boom)
    err_client = TestClient(err_app, raise_server_exceptions=False)
    err_resp = err_client.get("/api/v1/projects")
    assert err_resp.status_code == 500
    assert err_resp.json() == {"detail": "Internal server error."}
    assert "secret-internal-stack-trace" not in err_resp.text

    # MCP error boundary catches sqlite3.Error and RuntimeError cleanly
    svc = SiteLensService(settings=_settings(db_file), store=seed_database(tmp_path / "mcp_err.db", DATA_DIR))
    monkeypatch.setattr(mcp_server, "_service", svc)

    def _db_boom(project_id: str, zone_id: str) -> Any:
        raise sqlite3.OperationalError(f"database is locked ({project_id}/{zone_id})")

    monkeypatch.setattr(svc, "get_zone_context", _db_boom)
    mcp_err = mcp_server.get_zone_context("PROJ-HORIZON-DC1", "L2-ELEC-201")
    assert mcp_err["status"] == "ERROR"
    assert "database is locked" in mcp_err["handoff_reason"]


def test_multi_project_seeding_and_locate(tmp_path: Path) -> None:
    store = seed_database(tmp_path / "multi_proj.db", DATA_DIR)
    projects = {p["project_id"]: p for p in store.list_projects()}
    assert {
        "PROJ-HORIZON-DC1",
        "PROJ-MERIDIAN-T2",
        "PROJ-AURORA-FAB",
        "PROJ-SAHYADRI-MED",
    }.issubset(projects.keys())

    ahu = locate_warehouse_material(store, project_id="PROJ-MERIDIAN-T2", query="AHU-04")
    assert ahu.verdict == "LOCATED"
    assert ahu.matched_entities[0]["target_zone_id"] == "MER-ROOF-C4"

    xfmr = locate_warehouse_material(store, project_id="PROJ-AURORA-FAB", query="XFMR-03")
    assert xfmr.verdict == "LOCATED"
    assert xfmr.matched_entities[0]["target_zone_id"] == "AUR-CLEAN-L2"

    ats = locate_warehouse_material(store, project_id="PROJ-SAHYADRI-MED", query="ATS-ICU-01")
    assert ats.verdict == "LOCATED"
    assert ats.matched_entities[0]["target_zone_id"] == "SAH-ICU-L4"

    # Multi-candidate unstaged Locate query returns AMBIGUOUS_HANDOFF instead of UNMATCHED_FLAG
    multi_loc = locate_warehouse_material(store, project_id="PROJ-HORIZON-DC1", query="Panelboard")
    assert multi_loc.verdict == "AMBIGUOUS_HANDOFF"
    assert multi_loc.needs_human_review is True
    assert len(multi_loc.candidates) >= 2


def test_new_project_ocr_regex_dynamic_specs_and_pii_hardening(
    tmp_path: Path, response_schema: dict[str, Any]
) -> None:
    from app.extractors.vision_extractor import _TAG_RE, _ZONE_RE
    from app.privacy.sanitizer import scrub_pii_text

    # Multi-segment tags and zone placards extract without truncation
    for tag in ("PUMP-CWP1", "N2-SKID-01", "GEN-MED-02", "ATS-ICU-01", "XFMR-03", "AHU-04"):
        m = _TAG_RE.search(f"ASSET TAG: {tag}")
        assert m is not None and m.group(1).upper() == tag
    for zone in ("MER-ROOF-C4", "AUR-CLEAN-L2", "SAH-ICU-L4", "CONCOURSE ROOF"):
        assert _ZONE_RE.search(zone) is not None

    # Personal name next to domain word is redacted; actual vendor/site pair stays intact
    scrub_person = scrub_pii_text("Note from John West on Concourse Roof")
    assert scrub_person.pii_redacted is True
    assert "John West" not in scrub_person.clean_text
    assert "Concourse Roof" in scrub_person.clean_text

    scrub_vendor = scrub_pii_text("Carrier Commercial UPS in Switchroom E1", default_role="SUPT-01")
    assert "Meridian" in scrub_pii_text("Meridian Aero unit", default_role="SUPT-01").clean_text
    assert "Carrier Commercial" in scrub_vendor.clean_text

    # Dynamic key_specs surface clearance / transfer_time / exhaust_pressure cleanly
    store = seed_database(tmp_path / "specs.db", DATA_DIR)
    ups_obs = EquipmentObservation(
        source_label="ups.png",
        asset_tag="UPS-2B",
        serial="VT26UP802",
        model="Vertiv Liebert EXL 800kVA",
        observed_zone_id="MER-ELEC-E1",
        observed_voltage="415V",
        ocr_quality=0.95,
        ocr_bboxes=["UPS-2B 415V"],
        models_used=["rapidocr-en-v4"],
        input_tokens=0,
        output_tokens=0,
        faces_blurred=0,
        plates_blurred=0,
        mode="local",
    )
    ups_res = verify_equipment(store, project_id="PROJ-MERIDIAN-T2", observation=ups_obs, latency_ms=4)
    jsonschema.validate(instance=ups_res.model_dump(), schema=response_schema)
    assert ups_res.verdict == "VERIFIED_MATCH"
    sub_detail = next(a.detail for a in ups_res.recommended_actions if a.action == "VERIFY_SUBMITTAL_REQUIREMENTS")
    assert "65 kAIC" in (sub_detail or "")
    assert "1200mm Front Access" in (sub_detail or "")

    # Unexpected delivery item scrubs inline personal name
    obs_unexp = DeliveryObservation(
        source_label="slip.png",
        po_id="PO-7101",
        driver_id="DRIVER-07",
        lines=[DeliveredSlipLine(sku="SKU-X", asset_tag="John Miller", delivered_qty=1)],
        ocr_quality=0.92,
        ocr_bboxes=["SKU-X"],
        models_used=["rapidocr-en-v4"],
        input_tokens=0,
        output_tokens=0,
        faces_blurred=0,
        plates_blurred=0,
        mode="local",
    )
    deliv_res = reconcile_delivery(store, project_id="PROJ-MERIDIAN-T2", observation=obs_unexp, latency_ms=3)
    assert "John Miller" not in deliv_res.model_dump_json()



