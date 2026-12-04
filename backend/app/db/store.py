"""SQLite truth store and append-only audit/handoff ledger for SiteLens."""

from __future__ import annotations

import json
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS projects (
    project_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    location TEXT NOT NULL,
    raw_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS drawing_zones (
    zone_id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    name TEXT NOT NULL,
    level TEXT NOT NULL,
    sheet TEXT NOT NULL,
    rev TEXT NOT NULL,
    grid TEXT NOT NULL,
    svg_file TEXT NOT NULL,
    pin_x INTEGER NOT NULL,
    pin_y INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS po_lines (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    po_id TEXT NOT NULL,
    vendor TEXT NOT NULL,
    csi_division TEXT NOT NULL,
    po_status TEXT NOT NULL,
    line_number INTEGER NOT NULL,
    sku TEXT NOT NULL,
    asset_tag TEXT NOT NULL,
    model TEXT NOT NULL,
    serial TEXT NOT NULL,
    description TEXT NOT NULL,
    ordered_qty INTEGER NOT NULL,
    previously_received_qty INTEGER NOT NULL,
    unit TEXT NOT NULL,
    expected_zone_id TEXT NOT NULL,
    submittal_id TEXT,
    expected_voltage TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS submittals (
    submittal_id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    title TEXT NOT NULL,
    csi_division TEXT NOT NULL,
    status TEXT NOT NULL,
    page_count INTEGER NOT NULL,
    key_specs_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS schedule_activities (
    activity_id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    title TEXT NOT NULL,
    zone_id TEXT NOT NULL,
    linked_tags_json TEXT NOT NULL,
    planned_finish TEXT NOT NULL,
    float_days INTEGER NOT NULL,
    status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS warehouse_inventory (
    inventory_id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    asset_tag TEXT NOT NULL,
    po_id TEXT NOT NULL,
    po_line INTEGER NOT NULL,
    storage_zone_id TEXT NOT NULL,
    rack_or_bay TEXT NOT NULL,
    status TEXT NOT NULL,
    target_zone_id TEXT NOT NULL,
    scheduled_activity_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS handoffs (
    handoff_id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    tool TEXT NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL,
    candidates_json TEXT NOT NULL,
    selected_entity_id TEXT,
    decision TEXT,
    reviewer_role TEXT,
    idempotency_key TEXT UNIQUE,
    created_at TEXT NOT NULL,
    resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS audit_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    request_id TEXT NOT NULL,
    project_id TEXT NOT NULL,
    tool TEXT NOT NULL,
    verdict TEXT NOT NULL,
    confidence REAL NOT NULL,
    needs_human_review INTEGER NOT NULL,
    evidence_hash TEXT NOT NULL,
    response_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);
"""


class SiteLensStore:
    """Thread-safe SQLite repository for project truth records and audit logs."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as conn:
            conn.executescript(SCHEMA_SQL)

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(self.db_path), timeout=10.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA busy_timeout=10000")
        conn.execute("PRAGMA synchronous=NORMAL")
        conn.execute("PRAGMA foreign_keys=ON")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
