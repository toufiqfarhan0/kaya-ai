"""Idempotent seeder loading Project Horizon JSON records into SQLite."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from app.config import DATA_DIR, DEFAULT_DB_PATH
from app.db.store import SiteLensStore


def seed_database(db_path: Path = DEFAULT_DB_PATH, data_dir: Path = DATA_DIR) -> SiteLensStore:
    """Load synthetic Project Horizon records idempotently into SQLite."""
    store = SiteLensStore(db_path)

    project_data: dict[str, Any] = json.loads((data_dir / "project.json").read_text(encoding="utf-8"))
    project_id = str(project_data["project_id"])

    zones: list[dict[str, Any]] = json.loads((data_dir / "drawings_zones.json").read_text(encoding="utf-8"))
    pos: list[dict[str, Any]] = json.loads((data_dir / "purchase_orders.json").read_text(encoding="utf-8"))
    submittals: list[dict[str, Any]] = json.loads((data_dir / "submittals.json").read_text(encoding="utf-8"))
    schedule: list[dict[str, Any]] = json.loads((data_dir / "schedule.json").read_text(encoding="utf-8"))
    inventory: list[dict[str, Any]] = json.loads((data_dir / "warehouse_inventory.json").read_text(encoding="utf-8"))

    with store._connect() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO projects (project_id, name, location, raw_json) VALUES (?, ?, ?, ?)",
            (project_id, project_data["name"], project_data["location"], json.dumps(project_data)),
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

        for po in pos:
            po_id = po["po_id"]
            for line in po["lines"]:
                row_id = f"{po_id}:{line['line_number']}"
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
                        po_id,
                        po["vendor"],
                        po["csi_division"],
                        po["status"],
                        int(line["line_number"]),
                        line["sku"],
                        line["asset_tag"],
                        line["model"],
                        line["serial"],
                        line["description"],
