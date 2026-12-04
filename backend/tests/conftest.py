"""Shared pytest fixtures for SiteLens tests."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from app.config import DATA_DIR, SCHEMA_PATH, Settings
from app.db.seed import seed_database
from app.service import SiteLensService


@pytest.fixture()
def sitelens_service(tmp_path: Path) -> SiteLensService:
    """Create an isolated seeded SQLite DB + local-mode SiteLensService per test."""
    db_file = tmp_path / "test_sitelens.db"
    store = seed_database(db_path=db_file, data_dir=DATA_DIR)
    settings = Settings(
        mode="local",
        gemini_api_key=None,
        gemini_vision_model="gemini-2.5-flash",
        gemini_audio_model="gemini-2.5-flash",
        db_path=db_file,
        data_dir=DATA_DIR,
    )
    return SiteLensService(settings=settings, store=store)


@pytest.fixture(scope="session")
def response_schema() -> dict[str, Any]:
    """Load canonical SiteLensResponse JSON schema."""
    data: dict[str, Any] = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    return data
