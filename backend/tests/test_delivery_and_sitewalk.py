"""Delivery reconciliation, warehouse locator, and site-walk audio tests."""

from __future__ import annotations

import jsonschema
import pytest

from app.config import DATA_DIR, Settings
from app.engine.delivery_reconciler import (
    DeliveredSlipLine,
    DeliveryObservation,
    reconcile_delivery,
    reconcile_line_quantities,
)
from app.extractors.audio_extractor import extract_audio_observation
from app.extractors.vision_extractor import load_input_bytes
from app.service import SiteLensService


@pytest.mark.parametrize(
    ("ordered", "prev", "delivered", "exp_rem", "exp_var", "exp_status"),
    [
        (6, 0, 4, 6, -2, "SHORT"),
        (6, 0, 6, 6, 0, "COMPLETE"),
        (24, 12, 12, 12, 0, "COMPLETE"),
        (1, 0, 2, 1, 1, "OVER"),
        (1, 1, 0, 0, 0, "COMPLETE"),
    ],
)
def test_reconcile_line_quantities_invariant(
    ordered: int,
    prev: int,
    delivered: int,
    exp_rem: int,
    exp_var: int,
    exp_status: str,
) -> None:
    rem, var, status = reconcile_line_quantities(ordered, prev, delivered)
    assert rem == exp_rem
    assert var == exp_var
    assert status == exp_status


def test_reconcile_line_quantities_rejects_negative() -> None:
    with pytest.raises(ValueError):
        reconcile_line_quantities(5, 0, -1)


def test_po4422_short_delivery_catches_minus_2(
    sitelens_service: SiteLensService, response_schema: dict[str, object]
) -> None:
    resp = sitelens_service.reconcile_gate_delivery(
        project_id="PROJ-HORIZON-DC1",
        slip_image_path_or_b64=str(DATA_DIR / "fixtures" / "po4422_slip_short.png"),
        driver_id="Driver Ramesh Kumar",
    )
    jsonschema.validate(instance=resp.model_dump(), schema=response_schema)
    assert resp.verdict == "SHORT_SHIPMENT_HOLD"
    assert resp.status == "ACTION_REQUIRED"
    assert resp.privacy_audit.synthetic_actor_id == "DRIVER-ANON"
    lug_lines = [m for m in resp.matched_entities if m.get("asset_tag") == "LUG-KIT-400A"]
    assert len(lug_lines) == 1
    assert lug_lines[0]["variance"] == -2
    assert any(a.action == "SUBMIT_OSD_CLAIM_TO_VENDOR" and a.requires_approval for a in resp.recommended_actions)


def test_sitewalk_audio_extracts_actions_and_flags_lp2_ambiguity(
    sitelens_service: SiteLensService, response_schema: dict[str, object]
) -> None:
    resp = sitelens_service.process_site_walk_audio(
        project_id="PROJ-HORIZON-DC1",
        audio_path_or_b64=str(DATA_DIR / "fixtures" / "sitewalk_memo.wav"),
        speaker_role="Superintendent Suresh",
    )
    jsonschema.validate(instance=resp.model_dump(), schema=response_schema)
    assert resp.verdict == "CONTAINS_AMBIGUITIES_REVIEW"
    assert resp.status == "NEEDS_HUMAN_REVIEW"
    assert resp.needs_human_review is True
    assert resp.handoff_id is not None
    candidate_ids = {c.entity_id for c in resp.candidates}
    assert candidate_ids == {"PO-4422:1", "PO-4422:2"}
    assert any(d.code == "SCHEDULE_SLIP_REPORTED" for d in resp.discrepancies)
    assert resp.privacy_audit.synthetic_actor_id == "SUPT-01"


def test_locate_material_returns_rack_and_target(
    sitelens_service: SiteLensService, response_schema: dict[str, object]
) -> None:
    resp = sitelens_service.locate_material(
        project_id="PROJ-HORIZON-DC1",
        query="SWB-M1",
    )
    jsonschema.validate(instance=resp.model_dump(), schema=response_schema)
    assert resp.verdict == "LOCATED"
    assert resp.matched_entities[0]["rack_or_bay"] == "WH-HEAVY-BAY-A01"
    assert resp.matched_entities[0]["target_zone_id"] == "L2-ELEC-201"


def test_split_slip_lines_aggregate_and_over_shipment_holds(
    sitelens_service: SiteLensService,
) -> None:
    obs_split = DeliveryObservation(
        source_label="split_slip.png",
        po_id="PO-4422",
        driver_id="DRIVER-07",
        lines=[
            DeliveredSlipLine(sku="SQD-NQ442L2C-A", asset_tag="LP-2A", delivered_qty=1),
            DeliveredSlipLine(sku="SQD-NQ442L2C-B", asset_tag="LP-2B", delivered_qty=1),
            DeliveredSlipLine(sku="SQD-NLK-400", asset_tag="LUG-KIT-400A", delivered_qty=2),
            DeliveredSlipLine(sku="SQD-NLK-400", asset_tag="LUG-KIT-400A", delivered_qty=4),
        ],
        ocr_quality=0.95,
        ocr_bboxes=["slip rows"],
        models_used=["rapidocr-en-v4"],
        input_tokens=0,
        output_tokens=0,
        faces_blurred=0,
        plates_blurred=0,
        mode="local",
    )
    ok_resp = reconcile_delivery(
        sitelens_service.store, project_id="PROJ-HORIZON-DC1", observation=obs_split, latency_ms=3
    )
    assert ok_resp.verdict == "DELIVERY_COMPLETE"
    assert ok_resp.status == "OK"

    obs_over = DeliveryObservation(
        source_label="over_slip.png",
        po_id="PO-4422",
        driver_id="DRIVER-07",
        lines=[
            DeliveredSlipLine(sku="SQD-NQ442L2C-A", asset_tag="LP-2A", delivered_qty=1),
            DeliveredSlipLine(sku="SQD-NQ442L2C-B", asset_tag="LP-2B", delivered_qty=1),
            DeliveredSlipLine(sku="SQD-NLK-400", asset_tag="LUG-KIT-400A", delivered_qty=9),
        ],
        ocr_quality=0.95,
        ocr_bboxes=["slip rows"],
        models_used=["rapidocr-en-v4"],
        input_tokens=0,
        output_tokens=0,
        faces_blurred=0,
        plates_blurred=0,
        mode="local",
    )
    over_resp = reconcile_delivery(
        sitelens_service.store, project_id="PROJ-HORIZON-DC1", observation=obs_over, latency_ms=3
    )
    assert over_resp.verdict == "WRONG_ITEM_HOLD"
    assert over_resp.status == "ACTION_REQUIRED"


def test_short_data_uri_and_inline_json_with_slashes_work(
    sitelens_service: SiteLensService,
) -> None:
    raw, label = load_input_bytes(
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
        fixtures_root=DATA_DIR / "fixtures",
    )
    assert label == "uploaded_capture.png"
    assert raw.startswith(b"\x89PNG")

    audio_obs = extract_audio_observation(
        Settings(
            mode="local",
            gemini_api_key=None,
            gemini_vision_model="gemini-3.5-flash-lite",
            gemini_audio_model="gemini-3.5-flash-lite",
            db_path=sitelens_service.settings.db_path,
            data_dir=DATA_DIR,
        ),
        audio_path_or_b64='[{"start_ms": null, "text": "Check S/N 123/456 on CH-4B"}]',
    )
    assert len(audio_obs.segments) == 1
    assert "CH-4B" in audio_obs.segments[0].text


def test_locate_material_ambiguous_zone_includes_cad_coords(
    sitelens_service: SiteLensService, response_schema: dict[str, object]
) -> None:
    resp = sitelens_service.locate_material(
        project_id="PROJ-HORIZON-DC1",
        query="YARD-PAD-01",
    )
    jsonschema.validate(instance=resp.model_dump(), schema=response_schema)
    assert resp.verdict == "AMBIGUOUS_HANDOFF"
    assert len(resp.matched_entities) >= 2
    first = resp.matched_entities[0]
    assert first["storage_coords"]["sheet"] == "YARD-01"
    assert str(first["storage_coords"]["svg_file"]).endswith("YARD-01.svg")
    assert first["target_coords"]["sheet"] == "M-401"


def test_custom_project_ocr_zone_and_hyphenated_serial(
    sitelens_service: SiteLensService,
) -> None:
    from app.extractors.vision_extractor import _SERIAL_RE, _ZONE_RE

    sample_ocr = "ASSET: CH-901\nSERIAL: SN-ZN901-88\nZONE: ZEN-MECH-L1\n480V"
    s_m = _SERIAL_RE.search(sample_ocr)
    z_m = _ZONE_RE.search(sample_ocr)
    assert s_m is not None and s_m.group(1) == "SN-ZN901-88"
    assert z_m is not None and (z_m.group(1) or z_m.group(2)) == "ZEN-MECH-L1"


