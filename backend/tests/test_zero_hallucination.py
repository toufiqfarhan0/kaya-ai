"""Adversarial zero-hallucination and spatial verification tests."""

from __future__ import annotations

import jsonschema
import pytest

from app.config import DATA_DIR
from app.engine.confidence import should_escalate_to_human
from app.engine.entity_linker import link_equipment_candidates
from app.engine.spatial_checker import EquipmentObservation, _model_equiv, _norm_voltage, verify_equipment
from app.service import SiteLensService


def test_ch4b_wrong_floor_triggers_critical_stop(
    sitelens_service: SiteLensService, response_schema: dict[str, object]
) -> None:
    resp = sitelens_service.verify_site_equipment(
        project_id="PROJ-HORIZON-DC1",
        image_path_or_b64=str(DATA_DIR / "fixtures" / "ch4b_room302.png"),
    )
    jsonschema.validate(instance=resp.model_dump(), schema=response_schema)
    assert resp.verdict == "WRONG_LOCATION_CRITICAL"
    assert resp.status == "ACTION_REQUIRED"
    assert resp.needs_human_review is False
    assert resp.confidence >= 0.85
    assert resp.matched_entities[0]["asset_tag"] == "CH-4B"
    assert resp.matched_entities[0]["observed_zone"] == "L3-PLANT-302"
    assert resp.matched_entities[0]["expected_zone"] == "L4-PENTHOUSE-N"
    assert any(c.doc_id == "PO-4419" for c in resp.citations)
    assert any(c.doc_id == "M-401" for c in resp.citations)
    assert any(a.requires_approval for a in resp.recommended_actions)


def test_gen01_correct_pad_verified_match(
    sitelens_service: SiteLensService, response_schema: dict[str, object]
) -> None:
    resp = sitelens_service.verify_site_equipment(
        project_id="PROJ-HORIZON-DC1",
        image_path_or_b64=str(DATA_DIR / "fixtures" / "gen01_yard.png"),
    )
    jsonschema.validate(instance=resp.model_dump(), schema=response_schema)
    assert resp.verdict == "VERIFIED_MATCH"
    assert resp.status == "OK"
    assert resp.needs_human_review is False
    assert resp.confidence >= 0.85
    assert resp.discrepancies == []


def test_glare_unreadable_escalates_instead_of_guessing(
    sitelens_service: SiteLensService, response_schema: dict[str, object]
) -> None:
    resp = sitelens_service.verify_site_equipment(
        project_id="PROJ-HORIZON-DC1",
        image_path_or_b64=str(DATA_DIR / "fixtures" / "glare_unreadable.png"),
    )
    jsonschema.validate(instance=resp.model_dump(), schema=response_schema)
    assert resp.verdict == "AMBIGUOUS_HANDOFF"
    assert resp.needs_human_review is True
    assert resp.confidence < 0.78
    assert resp.handoff_id is not None


def test_unknown_equipment_never_fabricates_po(
    sitelens_service: SiteLensService, response_schema: dict[str, object]
) -> None:
    resp = sitelens_service.verify_site_equipment(
        project_id="PROJ-HORIZON-DC1",
        image_path_or_b64=str(DATA_DIR / "fixtures" / "pmp999_unknown.png"),
    )
    jsonschema.validate(instance=resp.model_dump(), schema=response_schema)
    assert resp.verdict == "UNMATCHED_FLAG"
    assert resp.status == "NO_MATCH"
    assert resp.needs_human_review is True
    assert resp.matched_entities == []
    assert all(c.source_type != "purchase_order" for c in resp.citations)


def test_unknown_project_returns_unmatched_with_citation(
    sitelens_service: SiteLensService, response_schema: dict[str, object]
) -> None:
    resp = sitelens_service.verify_site_equipment(
        project_id="NONEXISTENT-PROJ",
        image_path_or_b64=str(DATA_DIR / "fixtures" / "ch4b_room302.png"),
    )
    jsonschema.validate(instance=resp.model_dump(), schema=response_schema)
    assert resp.verdict == "UNMATCHED_FLAG"
    assert resp.needs_human_review is True
    assert len(resp.citations) >= 1


def test_voltage_spec_mismatch_caught(sitelens_service: SiteLensService) -> None:
    obs = EquipmentObservation(
        source_label="manual_test.png",
        asset_tag="SWB-M1",
        serial="SE26M99104",
        model="Square D QED-2 4000A",
        observed_zone_id="L2-ELEC-201",
        observed_voltage="208V",
        ocr_quality=0.98,
        ocr_bboxes=["bbox [0,0,10,10]: 'SWB-M1 208V'"],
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
        latency_ms=5,
    )
    assert resp.verdict == "SPEC_MISMATCH"
    assert resp.status == "ACTION_REQUIRED"
    assert any(d.code == "VOLTAGE_SPEC_MISMATCH" for d in resp.discrepancies)


def test_missing_or_unrecognized_zone_escalates_instead_of_clearing(
    sitelens_service: SiteLensService,
) -> None:
    obs = EquipmentObservation(
        source_label="no_placard.png",
        asset_tag="CH-4B",
        serial="U26K04812",
        model="Trane CGAM-120",
        observed_zone_id=None,
        observed_voltage="480V",
        ocr_quality=0.95,
        ocr_bboxes=["bbox [0,0,10,10]: 'CH-4B'"],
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
    assert resp.verdict == "AMBIGUOUS_HANDOFF"
    assert resp.needs_human_review is True
    assert resp.handoff_id is not None


def test_contradictory_serial_flagged_even_on_exact_tag(
    sitelens_service: SiteLensService,
) -> None:
    obs = EquipmentObservation(
        source_label="wrong_serial.png",
        asset_tag="CH-4B",
        serial="WRONG99999",
        model="Trane CGAM-120",
        observed_zone_id="L4-PENTHOUSE-N",
        observed_voltage="480V",
        ocr_quality=0.96,
        ocr_bboxes=["bbox [0,0,10,10]: 'CH-4B S/N WRONG99999'"],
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
    assert resp.verdict == "SPEC_MISMATCH"
    assert any(d.code == "SERIAL_MISMATCH" for d in resp.discrepancies)


@pytest.mark.parametrize(
    ("serial", "model", "expected_count"),
    [
        ("U26K04B12", "Trane CGAM-120", 1),  # 1-char OCR glitch with matching model
        ("ZZZZZZZZZ", None, 0),  # Garbage serial must never match
        (None, "Schneider NQ 225A Panelboard", 2),  # Ties LP-2A & LP-2B -> ambiguous
    ],
)
def test_entity_linker_precision_and_tie_detection(
    sitelens_service: SiteLensService,
    serial: str | None,
    model: str | None,
    expected_count: int,
) -> None:
    lines = sitelens_service.store.get_po_lines("PROJ-HORIZON-DC1")
    cands = link_equipment_candidates(lines, serial=serial, model=model)
    assert len(cands) == expected_count


def test_real_plate_voltage_and_ocr_model_normalization() -> None:
    assert _norm_voltage("127/220") == _norm_voltage("127/220V")
    assert _norm_voltage("480V") != _norm_voltage("208V")
    assert _model_equiv("MO0IC040X0000300729", "M00IC040X0000300729") is True
    assert _model_equiv("CGAM120", "CGAMO20") is False


def test_ambiguous_multi_panel_tie_and_low_score_escalate_via_gate(
    sitelens_service: SiteLensService,
) -> None:
    assert should_escalate_to_human(0.77, 1) is True
    assert should_escalate_to_human(0.95, 2) is True
    assert should_escalate_to_human(0.95, 1) is False

    obs = EquipmentObservation(
        source_label="ambig_panel_tie.png",
        asset_tag=None,
        serial=None,
        model="Schneider NQ 225A Panelboard",
        observed_zone_id="L2-ELEC-201",
        observed_voltage="208V",
        ocr_quality=0.95,
        ocr_bboxes=["bbox [0,0,10,10]: 'Schneider NQ 225A Panelboard'"],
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
    assert resp.verdict == "AMBIGUOUS_HANDOFF"
    assert resp.needs_human_review is True
    assert len(resp.candidates) == 2
    assert resp.handoff_id is not None
