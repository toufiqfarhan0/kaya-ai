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
                    json.dumps(sub["key_specs"]),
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
                    json.dumps(act["linked_tags"]),
                    act["planned_finish"],
                    int(act["float_days"]),
                    act["status"],
                ),
            )

        for inv in inventory:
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

    return store


if __name__ == "__main__":
    from app.config import Settings

    target_db = Settings.from_env().db_path
    seed_database(target_db)
    print(f"Seeded SiteLens SQLite database at {target_db}")
