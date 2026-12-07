"""Targeted regression tests for audio Whisper prompting, phone PII scrubbing, site-walk mapper, and handoff citations."""

from __future__ import annotations

import base64
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import jsonschema
import pytest

from app.config import DATA_DIR, Settings
from app.engine.sitewalk_mapper import (
    _DAY_SLIP_RE,
    AudioObservation,
    TranscriptSegment,
    _parse_day_count,
    map_site_walk,
)
from app.extractors import audio_extractor
from app.models.schemas import ResolveHandoffRequest
from app.privacy.sanitizer import scrub_pii_text
from app.service import SiteLensService


@pytest.mark.parametrize(
    ("phrase", "expected_days"),
    [
        ("will slip 4 days", 4),
        ("slipped 2 days", 2),
        ("2-day delay", 2),
        ("delayed by 3 days", 3),
        ("pushed back 3 days", 3),
        ("pushed back three days", 3),
        ("moved out 2 days", 2),
        ("moved back 2 days", 2),
        ("postponed 4 days", 4),
        ("postponed by 4 days", 4),
        ("held up 2 days", 2),
        ("held up by 2 days", 2),
        ("late by 3 days", 3),
        ("behind by 3 days", 3),
        ("extended 2 days", 2),
        ("extended by 2 days", 2),
    ],
)
def test_day_slip_regex_and_map_site_walk_extraction(
    sitelens_service: SiteLensService,
    phrase: str,
    expected_days: int,
) -> None:
    m = _DAY_SLIP_RE.search(phrase)
    assert m is not None, f"_DAY_SLIP_RE failed to match: {phrase!r}"
    token = next((g for g in m.groups() if g), "0")
    assert _parse_day_count(token) == expected_days

    obs = AudioObservation(
        source_label="slip_phrase.json",
        segments=[
            TranscriptSegment(
                start_ms=0,
                end_ms=4000,
                speaker="SUPT-01",
                text=f"ACT-401 CH-4B crane rigging {phrase}.",
            )
        ],
        models_used=["local-wav-stt-v1"],
        input_tokens=0,
        output_tokens=0,
        mode="local",
    )
    resp = map_site_walk(
        sitelens_service.store,
        project_id="PROJ-HORIZON-DC1",
        observation=obs,
        speaker_role="SUPT-01",
        latency_ms=2,
    )
    act_hits = [e for e in resp.matched_entities if e.get("activity_id") == "ACT-401"]
    assert len(act_hits) == 1
    assert act_hits[0]["delta_days"] == expected_days
    assert any(d.code == "SCHEDULE_SLIP_REPORTED" for d in resp.discrepancies)
    assert any(a.action == "PROPOSE_SCHEDULE_UPDATE" and a.target == "ACT-401" for a in resp.recommended_actions)


@pytest.mark.parametrize(
    "utterance",
    [
        "Please verify panel LP-2A or LP-2B in corridor 2.",
        "Confirm whether LP-2A vs. LP-2B is energized.",
        "Check panel LP-2A versus LP-2B on Level 2.",
    ],
)
def test_sitewalk_explicit_disjunction_flags_ambiguity(
    sitelens_service: SiteLensService,
    response_schema: dict[str, Any],
    utterance: str,
) -> None:
    obs = AudioObservation(
        source_label="disjunction.json",
        segments=[TranscriptSegment(start_ms=0, end_ms=5000, speaker="SUPT-01", text=utterance)],
        models_used=["local-wav-stt-v1"],
        input_tokens=0,
        output_tokens=0,
        mode="local",
    )
    resp = map_site_walk(
        sitelens_service.store,
        project_id="PROJ-HORIZON-DC1",
        observation=obs,
        speaker_role="SUPT-01",
        latency_ms=2,
    )
    jsonschema.validate(instance=resp.model_dump(), schema=response_schema)
    assert resp.verdict == "CONTAINS_AMBIGUITIES_REVIEW"
    assert resp.status == "NEEDS_HUMAN_REVIEW"
    assert resp.needs_human_review is True
    assert resp.handoff_id is not None
    assert {c.entity_id for c in resp.candidates} == {"PO-4422:1", "PO-4422:2"}
    assert any(d.code == "AMBIGUOUS_SPOKEN_ENTITY" for d in resp.discrepancies)
    confirmed_tags = {e.get("asset_tag") for e in resp.matched_entities if e.get("entity_type") == "po_line"}
    assert "LP-2A" not in confirmed_tags
    assert "LP-2B" not in confirmed_tags


def test_sitewalk_conjunction_does_not_falsely_trigger_ambiguity(
    sitelens_service: SiteLensService,
    response_schema: dict[str, Any],
) -> None:
    obs = AudioObservation(
        source_label="conjunction.json",
        segments=[
            TranscriptSegment(
                start_ms=0,
                end_ms=4000,
                speaker="SUPT-01",
                text="Inspect CH-4B and GEN-01.",
            )
        ],
        models_used=["local-wav-stt-v1"],
        input_tokens=0,
        output_tokens=0,
        mode="local",
    )
    resp = map_site_walk(
        sitelens_service.store,
        project_id="PROJ-HORIZON-DC1",
        observation=obs,
        speaker_role="SUPT-01",
        latency_ms=2,
    )
    jsonschema.validate(instance=resp.model_dump(), schema=response_schema)
    assert resp.verdict == "ACTIONS_EXTRACTED"
    assert resp.needs_human_review is False
    assert resp.candidates == []
    assert not any(d.code == "AMBIGUOUS_SPOKEN_ENTITY" for d in resp.discrepancies)
    confirmed_tags = {e.get("asset_tag") for e in resp.matched_entities if e.get("entity_type") == "po_line"}
    assert confirmed_tags == {"CH-4B", "GEN-01"}


def test_sitewalk_mixed_confirmed_and_disjunction_splits_cleanly(
    sitelens_service: SiteLensService,
) -> None:
    obs = AudioObservation(
        source_label="mixed.json",
        segments=[
            TranscriptSegment(
                start_ms=0,
                end_ms=5000,
                speaker="SUPT-01",
                text="Inspect CH-4B, and confirm LP-2A or LP-2B.",
            )
        ],
        models_used=["local-wav-stt-v1"],
        input_tokens=0,
        output_tokens=0,
        mode="local",
    )
    resp = map_site_walk(
        sitelens_service.store,
        project_id="PROJ-HORIZON-DC1",
        observation=obs,
        speaker_role="SUPT-01",
        latency_ms=2,
    )
    assert resp.verdict == "CONTAINS_AMBIGUITIES_REVIEW"
    assert resp.needs_human_review is True
    assert {c.entity_id for c in resp.candidates} == {"PO-4422:1", "PO-4422:2"}
    confirmed_tags = {e.get("asset_tag") for e in resp.matched_entities if e.get("entity_type") == "po_line"}
    assert confirmed_tags == {"CH-4B"}


def test_dynamic_whisper_prompt_scoped_per_project_and_fallback(
    sitelens_service: SiteLensService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sitelens_service.store.import_project_bundle(
        {
            "project_id": "PROJ-CUSTOM-99",
            "name": "Custom Bio Plant",
            "location": "San Diego, CA",
            "zones": [
                {
                    "zone_id": "BIO-MECH-L3",
                    "name": "Cleanroom Mezzanine",
                    "level": "Level 3",
                    "sheet": "M-301",
                    "rev": "Rev 1",
                    "grid": "C-4",
                    "svg_file": "M-401.svg",
                    "pin_x": 100,
                    "pin_y": 100,
                }
            ],
            "po_lines": [
                {
                    "po_id": "PO-8840",
                    "vendor": "Pacific CleanAir",
                    "csi_division": "23",
                    "po_status": "OPEN",
                    "line_number": 1,
                    "sku": "AHU-39HQ-9X",
                    "asset_tag": "AHU-9X",
                    "model": "39HQ-120",
                    "serial": "SN-BIO-99401",
                    "description": "Cleanroom Air Handling Unit",
                    "ordered_qty": 1,
                    "previously_received_qty": 0,
                    "unit": "EA",
                    "expected_zone_id": "BIO-MECH-L3",
                    "expected_voltage": "480V",
                }
            ],
        }
    )

    seen_prompts: list[str] = []

    class _FakeModel:
        def transcribe(self, _buf: Any, **kwargs: Any) -> tuple[list[Any], None]:
            seen_prompts.append(str(kwargs.get("initial_prompt", "")))
            seg = SimpleNamespace(
                start=0.0,
                end=2.0,
                text="Check AHU-9X in BIO-MECH-L3.",
                words=[],
            )
            return [seg], None

    monkeypatch.setattr(audio_extractor, "_get_whisper_model", lambda: _FakeModel())
    wav_b64 = "data:audio/wav;base64," + base64.b64encode(
        (DATA_DIR / "fixtures" / "sitewalk_memo.wav").read_bytes()
    ).decode("ascii")

    resp_custom = sitelens_service.process_site_walk_audio(
        project_id="PROJ-CUSTOM-99",
        audio_path_or_b64=wav_b64,
    )
    assert resp_custom.verdict == "ACTIONS_EXTRACTED"
    assert len(seen_prompts) == 1
    assert "AHU-9X" in seen_prompts[0]
    assert "PO-8840" in seen_prompts[0]
    assert "BIO-MECH-L3" in seen_prompts[0]
    assert "CH-4B" not in seen_prompts[0]

    # Unknown project falls back cleanly to generic prompt (no Horizon tags)
    sitelens_service.process_site_walk_audio(
        project_id="PROJ-DOES-NOT-EXIST",
        audio_path_or_b64=wav_b64,
    )
    assert len(seen_prompts) == 2
    assert "CH-4B" not in seen_prompts[1]
    assert seen_prompts[1].startswith("Construction site walk:")


def test_sanitizer_redacts_asr_clipped_phones_and_preserves_dates_and_tags() -> None:
    res = scrub_pii_text("SUPT-01 at 415-55-0192")
    assert res.clean_text == "SUPT-01 at [REDACTED-PHONE]"
    assert res.pii_redacted is True

    res_dotted = scrub_pii_text("Call 415.55.0192 about PO-4422")
    assert res_dotted.clean_text == "Call [REDACTED-PHONE] about PO-4422"
    assert res_dotted.pii_redacted is True

    for safe_token in ("2026-12-07", "PO-4422", "L3-PLANT-302", "TAG-415-55-0192"):
        safe = scrub_pii_text(f"Verify {safe_token} status")
        assert safe.clean_text == f"Verify {safe_token} status"
        assert safe.pii_redacted is False


def test_handoff_citation_distinguishes_reject_flag_from_confirm(
    sitelens_service: SiteLensService,
    response_schema: dict[str, Any],
) -> None:
    walk = sitelens_service.process_site_walk_audio(
        project_id="PROJ-HORIZON-DC1",
        audio_path_or_b64=str(DATA_DIR / "fixtures" / "sitewalk_memo.wav"),
    )
    assert walk.handoff_id is not None

    rej = sitelens_service.resolve_human_handoff(
        ResolveHandoffRequest(
            handoff_id=walk.handoff_id,
            selected_entity_id=walk.handoff_id,
            decision="REJECT_FLAG",
            reviewer_role="PM-01",
            idempotency_key="fault5-reject-1",
        )
    )
    jsonschema.validate(instance=rej.model_dump(), schema=response_schema)
    assert rej.citations[0].ref == f"Flagged {walk.handoff_id} for PM review (new resolution recorded)"

    rej_replay = sitelens_service.resolve_human_handoff(
        ResolveHandoffRequest(
            handoff_id=walk.handoff_id,
            selected_entity_id=walk.handoff_id,
            decision="REJECT_FLAG",
            reviewer_role="PM-01",
            idempotency_key="fault5-reject-1",
        )
    )
    assert rej_replay.citations[0].ref == f"Flagged {walk.handoff_id} for PM review (idempotent replay receipt)"

    walk2 = sitelens_service.process_site_walk_audio(
        project_id="PROJ-HORIZON-DC1",
        audio_path_or_b64=str(DATA_DIR / "fixtures" / "sitewalk_memo.wav"),
    )
    assert walk2.handoff_id is not None
    conf = sitelens_service.resolve_human_handoff(
        ResolveHandoffRequest(
            handoff_id=walk2.handoff_id,
            selected_entity_id="PO-4422:1",
            decision="CONFIRM_ACTION",
            reviewer_role="PM-01",
            idempotency_key="fault5-confirm-1",
        )
    )
    assert conf.citations[0].ref == "Confirmed PO-4422:1 (new resolution recorded)"


def test_live_fresh_walkdown_memo_wav_end_to_end(
    sitelens_service: SiteLensService,
    monkeypatch: pytest.MonkeyPatch,
    response_schema: dict[str, Any],
) -> None:
    wav_path = Path(
        r"C:\Users\toufi\.gemini\antigravity\brain\9cb7707f-e65c-44dc-a81a-62745eb14337\scratch\fresh_e2e\fresh_walkdown_memo.wav"
    )
    if not wav_path.is_file():
        pytest.skip("Scratch fresh_walkdown_memo.wav not present on this machine.")

    monkeypatch.setenv("SITELENS_MODE", "local")
    b64 = "data:audio/wav;base64," + base64.b64encode(wav_path.read_bytes()).decode("ascii")
    resp = sitelens_service.process_site_walk_audio(
        project_id="PROJ-HORIZON-DC1",
        audio_path_or_b64=b64,
        speaker_role="SUPT-01",
    )
    jsonschema.validate(instance=resp.model_dump(), schema=response_schema)
    assert resp.verdict == "CONTAINS_AMBIGUITIES_REVIEW"
    assert resp.needs_human_review is True
    assert resp.privacy_audit.pii_redacted is True
    all_citation_refs = " ".join(c.ref for c in resp.citations)
    assert "[REDACTED-PHONE]" in all_citation_refs
    assert "415-55-0192" not in resp.model_dump_json()
    act_401 = [e for e in resp.matched_entities if e.get("activity_id") == "ACT-401"]
    assert len(act_401) == 1
    assert act_401[0]["delta_days"] == 3
