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
