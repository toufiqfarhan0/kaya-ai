"""SQLite truth store and append-only audit/handoff ledger for SiteLens."""

from __future__ import annotations

import json
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.config import HandoffConflictError, InvalidSelectionError, ProjectConflictError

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
            raise ProjectConflictError(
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
                        raise ProjectConflictError(f"{label} ID '{pk_val}' conflicts with an existing project record.")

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
                        planned_finish, float_days, status
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        act["activity_id"],
                        project_id,
                        act["title"],
                        act["zone_id"],
                        json.dumps(act.get("linked_tags", [])),
                        act["planned_finish"],
                        int(act["float_days"]),
                        act["status"],
                    ),
                )

            for inv in warehouse:
                conn.execute(
                    """
                    INSERT OR REPLACE INTO warehouse_inventory (
                        inventory_id, project_id, asset_tag, po_id, po_line,
                        storage_zone_id, rack_or_bay, status, target_zone_id, scheduled_activity_id
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        inv["inventory_id"],
                        project_id,
                        inv["asset_tag"],
                        inv["po_id"],
                        int(inv["po_line"]),
                        inv["storage_zone_id"],
                        inv["rack_or_bay"],
                        inv["status"],
                        inv["target_zone_id"],
                        inv["scheduled_activity_id"],
                    ),
                )

        return {
            "project_id": project_id,
            "name": bundle["name"],
            "location": bundle.get("location", "Field Site"),
            "zone_count": len(zones),
            "po_line_count": len(po_lines),
            "open_handoff_count": len(self.list_open_handoffs(project_id)),
        }

    def get_zones(self, project_id: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM drawing_zones WHERE project_id = ?", (project_id,)).fetchall()
            return [dict(r) for r in rows]

    def get_zone(self, project_id: str, zone_id: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM drawing_zones WHERE project_id = ? AND zone_id = ?",
                (project_id, zone_id),
            ).fetchone()
            return dict(row) if row else None

    def get_po_lines(self, project_id: str, po_id: str | None = None) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if po_id:
                rows = conn.execute(
                    "SELECT * FROM po_lines WHERE project_id = ? AND po_id = ? ORDER BY line_number",
                    (project_id, po_id),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM po_lines WHERE project_id = ? ORDER BY po_id, line_number",
                    (project_id,),
                ).fetchall()
            return [dict(r) for r in rows]

    def get_submittal(self, project_id: str, submittal_id: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM submittals WHERE project_id = ? AND submittal_id = ?",
                (project_id, submittal_id),
            ).fetchone()
            if not row:
                return None
            data = dict(row)
            data["key_specs"] = json.loads(data["key_specs_json"])
            return data

    def get_schedule_activities(self, project_id: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM schedule_activities WHERE project_id = ?", (project_id,)).fetchall()
            out: list[dict[str, Any]] = []
            for r in rows:
                item = dict(r)
                item["linked_tags"] = json.loads(item["linked_tags_json"])
                out.append(item)
            return out

    def get_warehouse_items(self, project_id: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute("SELECT * FROM warehouse_inventory WHERE project_id = ?", (project_id,)).fetchall()
            return [dict(r) for r in rows]

    def create_handoff(
        self,
        handoff_id: str,
        project_id: str,
        tool: str,
        reason: str,
        candidates: list[dict[str, Any]],
    ) -> None:
        now = datetime.now(UTC).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO handoffs (
                    handoff_id, project_id, tool, reason, status,
                    candidates_json, created_at
                ) VALUES (?, ?, ?, ?, 'OPEN', ?, ?)
                """,
                (handoff_id, project_id, tool, reason, json.dumps(candidates), now),
            )

    def get_handoff(self, handoff_id: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM handoffs WHERE handoff_id = ?", (handoff_id,)).fetchone()
            if not row:
                return None
            data = dict(row)
            data["candidates"] = json.loads(data["candidates_json"])
            return data

    def list_open_handoffs(self, project_id: str) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM handoffs WHERE project_id = ? AND status = 'OPEN' ORDER BY created_at DESC",
                (project_id,),
            ).fetchall()
            out: list[dict[str, Any]] = []
            for r in rows:
                d = dict(r)
                d["candidates"] = json.loads(d["candidates_json"])
                out.append(d)
            return out

    def resolve_handoff_idempotent(
        self,
        handoff_id: str,
        selected_entity_id: str,
        decision: str,
        reviewer_role: str,
        idempotency_key: str,
    ) -> tuple[dict[str, Any], bool]:
        """Resolve an OPEN handoff or return existing receipt for matching idempotency_key.

        Returns (handoff_record, created_new_resolution).
        """
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            existing_by_key = conn.execute(
                "SELECT * FROM handoffs WHERE idempotency_key = ?", (idempotency_key,)
            ).fetchone()
            if existing_by_key is not None:
                data = dict(existing_by_key)
                if (
                    data["handoff_id"] != handoff_id
                    or data["selected_entity_id"] != selected_entity_id
                    or data["decision"] != decision
                ):
                    raise HandoffConflictError(
                        "idempotency_key already bound to a different handoff, candidate, or decision"
                    )
                data["candidates"] = json.loads(data["candidates_json"])
                return data, False

            row = conn.execute("SELECT * FROM handoffs WHERE handoff_id = ?", (handoff_id,)).fetchone()
            if row is None:
                raise KeyError(f"Unknown handoff_id: {handoff_id}")

            data = dict(row)
            candidates = json.loads(data["candidates_json"])
            valid_ids = {str(c.get("entity_id", "")) for c in candidates}
            if decision != "REJECT_FLAG" and valid_ids and selected_entity_id not in valid_ids:
                raise InvalidSelectionError(
                    f"selected_entity_id '{selected_entity_id}' not in candidate set {sorted(valid_ids)}"
                )
            if not valid_ids and decision == "APPROVE_MATCH":
                po_match = conn.execute(
                    "SELECT 1 FROM po_lines WHERE project_id = ? AND (id = ? OR asset_tag = ?)",
                    (data["project_id"], selected_entity_id, selected_entity_id),
                ).fetchone()
                if po_match is None:
                    raise InvalidSelectionError(
                        f"Cannot APPROVE_MATCH unknown entity '{selected_entity_id}' without candidates."
                    )
            if data["status"] == "RESOLVED":
                raise HandoffConflictError(f"handoff_id '{handoff_id}' is already resolved under a different key")

            now = datetime.now(UTC).isoformat()
            cur = conn.execute(
                """
                UPDATE handoffs
                SET status = 'RESOLVED',
                    selected_entity_id = ?,
                    decision = ?,
                    reviewer_role = ?,
                    idempotency_key = ?,
                    resolved_at = ?
                WHERE handoff_id = ? AND status = 'OPEN'
                """,
                (selected_entity_id, decision, reviewer_role, idempotency_key, now, handoff_id),
            )
            if cur.rowcount != 1:
                raise HandoffConflictError(
                    f"handoff_id '{handoff_id}' was concurrently resolved under a different key"
                )
            updated = conn.execute("SELECT * FROM handoffs WHERE handoff_id = ?", (handoff_id,)).fetchone()
            assert updated is not None
            result = dict(updated)
            result["candidates"] = json.loads(result["candidates_json"])
            return result, True

    def append_audit(
        self,
        request_id: str,
        project_id: str,
        tool: str,
        verdict: str,
        confidence: float,
        needs_human_review: bool,
        evidence_hash: str,
        response_json: str,
    ) -> None:
        now = datetime.now(UTC).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO audit_ledger (
                    request_id, project_id, tool, verdict, confidence,
                    needs_human_review, evidence_hash, response_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    request_id,
                    project_id,
                    tool,
                    verdict,
                    confidence,
                    1 if needs_human_review else 0,
                    evidence_hash,
                    response_json,
                    now,
                ),
            )

    def list_audit(self, project_id: str, limit: int = 20) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM audit_ledger WHERE project_id = ? ORDER BY id DESC LIMIT ?",
                (project_id, limit),
            ).fetchall()
            out: list[dict[str, Any]] = []
            for r in rows:
                d = dict(r)
                d["response"] = json.loads(d["response_json"])
                out.append(d)
            return out
