"""Privacy sanitization, DB seed idempotency, and handoff idempotency tests."""

from __future__ import annotations

import io
from pathlib import Path

import pytest
from PIL import Image

from app.config import DATA_DIR
from app.db.seed import seed_database
from app.models.schemas import ResolveHandoffRequest
from app.privacy.sanitizer import sanitize_image_bytes, scrub_pii_text
from app.service import SiteLensService


def test_scrub_pii_text_replaces_names_phones_and_emails() -> None:
    raw = "Driver Rajesh Patel (+91 9876543210, rajesh@vendor.in) delivered crate."
    res = scrub_pii_text(raw, default_role="SUPT-01")
    assert "Rajesh" not in res.clean_text
    assert "Patel" not in res.clean_text
    assert "delivered crate" in res.clean_text
    assert "9876543210" not in res.clean_text
    assert "rajesh@vendor.in" not in res.clean_text
    assert "DRIVER-ANON" in res.clean_text
    assert res.pii_redacted is True


def test_sanitize_image_bytes_returns_valid_png() -> None:
    img = Image.new("RGB", (200, 200), (100, 120, 140))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    out = sanitize_image_bytes(buf.getvalue())
    assert len(out.sanitized_bytes) > 0
    reopened = Image.open(io.BytesIO(out.sanitized_bytes))
    assert reopened.size == (200, 200)


def test_seed_database_is_idempotent(tmp_path: Path) -> None:
    db_file = tmp_path / "idem.db"
    s1 = seed_database(db_file, DATA_DIR)
    count1 = len(s1.get_po_lines("PROJ-HORIZON-DC1"))
    s2 = seed_database(db_file, DATA_DIR)
    count2 = len(s2.get_po_lines("PROJ-HORIZON-DC1"))
    assert count1 == count2 == 8


def test_handoff_resolution_idempotent_on_replay(sitelens_service: SiteLensService) -> None:
    walk = sitelens_service.process_site_walk_audio(
        project_id="PROJ-HORIZON-DC1",
        audio_path_or_b64=str(DATA_DIR / "fixtures" / "sitewalk_memo.wav"),
    )
    assert walk.handoff_id is not None

    req = ResolveHandoffRequest(
        handoff_id=walk.handoff_id,
        selected_entity_id="PO-4422:1",
        decision="CONFIRM_ACTION",
        reviewer_role="PM-01",
        idempotency_key="idem-key-lp2a-001",
    )
    first = sitelens_service.resolve_human_handoff(req)
    second = sitelens_service.resolve_human_handoff(req)

    assert first.verdict == "HANDOFF_RESOLVED"
    assert first.matched_entities[0]["created_new"] is True
    assert second.matched_entities[0]["created_new"] is False
    assert sitelens_service.store.list_open_handoffs("PROJ-HORIZON-DC1") == []

    with pytest.raises(ValueError, match="idempotency_key"):
        sitelens_service.resolve_human_handoff(
            ResolveHandoffRequest(
                handoff_id="ho_other_handoff",
                selected_entity_id="PO-4422:1",
                decision="CONFIRM_ACTION",
                reviewer_role="PM-01",
                idempotency_key="idem-key-lp2a-001",
            )
        )


def test_scrub_pii_catches_us_phone_and_uppercase_role() -> None:
    res = scrub_pii_text("DRIVER JOHN DOE called 555-123-4567")
    assert "JOHN DOE" not in res.clean_text
    assert "555-123-4567" not in res.clean_text
    assert "DRIVER-ANON" in res.clean_text
