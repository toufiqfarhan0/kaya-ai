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
        finally:
            conn.close()

    def project_exists(self, project_id: str) -> bool:
        with self._connect() as conn:
            row = conn.execute("SELECT 1 FROM projects WHERE project_id = ?", (project_id,)).fetchone()
            return row is not None

    def list_projects(self) -> list[dict[str, Any]]:
        """List all registered projects with PO line and zone counts."""
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT p.project_id, p.name, p.location,
                       (SELECT COUNT(*) FROM drawing_zones z WHERE z.project_id = p.project_id)
                           AS zone_count,
                       (SELECT COUNT(*) FROM po_lines l WHERE l.project_id = p.project_id)
                           AS po_line_count,
                       (SELECT COUNT(*) FROM handoffs h
                        WHERE h.project_id = p.project_id AND h.status = 'OPEN')
                           AS open_handoff_count
                FROM projects p
                ORDER BY CASE WHEN p.project_id = 'PROJ-HORIZON-DC1' THEN 0 ELSE 1 END, p.project_id
                """
            ).fetchall()
            return [dict(r) for r in rows]

    def import_project_bundle(self, bundle: dict[str, Any]) -> dict[str, Any]:
        """Insert or update a custom project truth bundle in SQLite without disturbing reference projects."""
        project_id = str(bundle["project_id"])
        if project_id == "PROJ-HORIZON-DC1":
            raise ValueError(
                "Cannot overwrite built-in reference project 'PROJ-HORIZON-DC1'; use a distinct project_id."
            )

        zones: list[dict[str, Any]] = list(bundle.get("zones", []))
        po_lines: list[dict[str, Any]] = list(bundle.get("po_lines", []))
        schedule: list[dict[str, Any]] = list(bundle.get("schedule", []))
        warehouse: list[dict[str, Any]] = list(bundle.get("warehouse", []))
        submittals: list[dict[str, Any]] = list(bundle.get("submittals", []))

        zone_ids = {z["zone_id"] for z in zones}
        for line in po_lines:
            if line["expected_zone_id"] not in zone_ids:
                po_ref = f"{line['po_id']}:{line['line_number']}"
                raise ValueError(f"PO line {po_ref} references unknown zone '{line['expected_zone_id']}'.")

        with self._connect() as conn:
            # Verify primary keys do not collide with a different project
            pk_checks: list[tuple[str, str, list[dict[str, Any]], str]] = [
                ("drawing_zones", "zone_id", zones, "Zone"),
                ("submittals", "submittal_id", submittals, "Submittal"),
                ("schedule_activities", "activity_id", schedule, "Schedule"),
                ("warehouse_inventory", "inventory_id", warehouse, "Inventory"),
            ]
            for table, pk_col, items, label in pk_checks:
                for item in items:
                    pk_val = item[pk_col]
                    existing = conn.execute(
                        f"SELECT project_id FROM {table} WHERE {pk_col} = ?",
                        (pk_val,),
                    ).fetchone()
                    if existing and existing["project_id"] != project_id:
                        raise ValueError(f"{label} ID '{pk_val}' conflicts with an existing project record.")

            for table in (
                "drawing_zones",
                "po_lines",
                "submittals",
                "schedule_activities",
                "warehouse_inventory",
            ):
                conn.execute(f"DELETE FROM {table} WHERE project_id = ?", (project_id,))
            conn.execute(
                "DELETE FROM handoffs WHERE project_id = ? AND status = 'OPEN'",
                (project_id,),
            )

            project_meta = {
                "project_id": project_id,
                "name": bundle["name"],
                "location": bundle.get("location", "Field Site"),
            }
            conn.execute(
                "INSERT OR REPLACE INTO projects (project_id, name, location, raw_json) VALUES (?, ?, ?, ?)",
                (
                    project_id,
                    bundle["name"],
                    project_meta["location"],
                    json.dumps(project_meta),
                ),
            )

            for z in zones:
                conn.execute(
                    """
                    INSERT OR REPLACE INTO drawing_zones (
                        zone_id, project_id, name, level, sheet, rev, grid, svg_file, pin_x, pin_y
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        z["zone_id"],
                        project_id,
                        z["name"],
                        z["level"],
                        z["sheet"],
                        z["rev"],
                        z["grid"],
                        z["svg_file"],
                        int(z["pin_x"]),
                        int(z["pin_y"]),
                    ),
                )

            for line in po_lines:
                row_id = f"{project_id}:{line['po_id']}:{line['line_number']}"
                conn.execute(
                    """
                    INSERT OR REPLACE INTO po_lines (
                        id, project_id, po_id, vendor, csi_division, po_status,
                        line_number, sku, asset_tag, model, serial, description,
                        ordered_qty, previously_received_qty, unit,
                        expected_zone_id, submittal_id, expected_voltage
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        row_id,
                        project_id,
                        line["po_id"],
                        line["vendor"],
                        line["csi_division"],
                        line["po_status"],
                        int(line["line_number"]),
                        line["sku"],
                        line["asset_tag"],
                        line["model"],
                        line["serial"],
                        line["description"],
                        int(line["ordered_qty"]),
                        int(line["previously_received_qty"]),
                        line["unit"],
                        line["expected_zone_id"],
                        line.get("submittal_id"),
                        line.get("expected_voltage", "N/A"),
                    ),
                )

            for sub in submittals:
                conn.execute(
                    """
                    INSERT OR REPLACE INTO submittals (
                        submittal_id, project_id, title, csi_division, status, page_count, key_specs_json
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        sub["submittal_id"],
                        project_id,
                        sub["title"],
                        sub["csi_division"],
                        sub["status"],
                        int(sub["page_count"]),
                        json.dumps(sub.get("key_specs", {})),
                    ),
                )

            for act in schedule:
                conn.execute(
                    """
                    INSERT OR REPLACE INTO schedule_activities (
                        activity_id, project_id, title, zone_id, linked_tags_json,
