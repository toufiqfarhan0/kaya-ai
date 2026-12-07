"""Idempotent seeder loading Project Horizon JSON records into SQLite."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from app.config import DATA_DIR, DEFAULT_DB_PATH
from app.db.store import SiteLensStore

SEEDED_PROJECT_IDS: tuple[str, ...] = (
    "PROJ-HORIZON-DC1",
    "PROJ-AURORA-FAB",
    "PROJ-MERIDIAN-T2",
    "PROJ-SAHYADRI-MED",
)

EXTRA_SEED_BUNDLES: tuple[dict[str, Any], ...] = (
    {
        "project": {
            "project_id": "PROJ-MERIDIAN-T2",
            "name": "Meridian Aero — Terminal 2 Concourse",
            "location": "Bengaluru, IN",
        },
        "zones": [
            {
                "zone_id": "MER-MECH-B1",
                "name": "Basement Chiller Plant B1",
                "level": "Level B1",
                "sheet": "M-301",
                "rev": "Rev 2",
                "grid": "B2",
                "svg_file": "floorplans/M-301.svg",
                "pin_x": 290,
                "pin_y": 210,
            },
            {
                "zone_id": "MER-ROOF-C4",
                "name": "Concourse Roof Cooling Deck C4",
                "level": "Level Roof",
                "sheet": "M-401",
                "rev": "Rev 1",
                "grid": "C3",
                "svg_file": "floorplans/M-401.svg",
                "pin_x": 500,
                "pin_y": 185,
            },
            {
                "zone_id": "MER-ELEC-E1",
                "name": "Terminal Main Switchroom E1",
                "level": "Level 1",
                "sheet": "E-201",
                "rev": "Rev 3",
                "grid": "A4",
                "svg_file": "floorplans/E-201.svg",
                "pin_x": 340,
                "pin_y": 220,
            },
            {
                "zone_id": "MER-GATE-B",
                "name": "Concourse Gate B Receiving Bay",
                "level": "Ground Yard",
                "sheet": "M-101",
                "rev": "Rev 1",
                "grid": "A1",
                "svg_file": "floorplans/YARD-01.svg",
                "pin_x": 180,
                "pin_y": 310,
            },
        ],
        "po_lines": [
            {
                "po_id": "PO-7101",
                "vendor": "Carrier Commercial HVAC",
                "csi_division": "23 73 13",
                "po_status": "IN_TRANSIT",
                "line_number": 1,
                "sku": "CRR-39HQ-108",
                "asset_tag": "AHU-04",
                "model": "Carrier 39HQ-108",
                "serial": "CR26AH004",
                "description": "Custom Rooftop Air Handling Unit (415V 3Ph)",
                "ordered_qty": 2,
                "previously_received_qty": 1,
                "unit": "EA",
                "expected_zone_id": "MER-ROOF-C4",
                "submittal_id": "SUB-7101",
                "expected_voltage": "415V",
            },
            {
                "po_id": "PO-7102",
                "vendor": "Vertiv Power Systems",
                "csi_division": "26 33 53",
                "po_status": "OPEN",
                "line_number": 1,
                "sku": "VRT-EXL-800",
                "asset_tag": "UPS-2B",
                "model": "Vertiv Liebert EXL 800kVA",
                "serial": "VT26UP802",
                "description": "800kVA Static Uninterruptible Power System",
                "ordered_qty": 1,
                "previously_received_qty": 0,
                "unit": "EA",
                "expected_zone_id": "MER-ELEC-E1",
                "submittal_id": "SUB-7102",
                "expected_voltage": "415V",
            },
            {
                "po_id": "PO-7103",
                "vendor": "Grundfos Pumps India",
                "csi_division": "23 21 23",
                "po_status": "PARTIAL",
                "line_number": 1,
                "sku": "GF-CR95-4",
                "asset_tag": "PUMP-CWP1",
                "model": "Grundfos CR95-4",
                "serial": "GF26PM109",
                "description": "Vertical Multistage Chilled Water Pump",
                "ordered_qty": 4,
                "previously_received_qty": 2,
                "unit": "EA",
                "expected_zone_id": "MER-MECH-B1",
                "submittal_id": "SUB-7101",
                "expected_voltage": "415V",
            },
        ],
        "submittals": [
            {
                "submittal_id": "SUB-7101",
                "title": "Concourse HVAC AHUs & Chilled Water Pumps",
                "csi_division": "23 73 13",
                "status": "APPROVED",
                "page_count": 32,
                "key_specs": {"voltage": "415V", "phase": "3-Phase", "vibration_isolation": "Inertia Base Required"},
            },
            {
                "submittal_id": "SUB-7102",
                "title": "800kVA Static UPS & Battery Cabinet",
                "csi_division": "26 33 53",
                "status": "APPROVED_AS_NOTED",
                "page_count": 18,
                "key_specs": {"voltage": "415V", "short_circuit_kaic": "65 kAIC", "clearance": "1200mm Front Access"},
            },
        ],
        "schedule": [
            {
                "activity_id": "ACT-701",
                "title": "Rig & Align Roof AHU-04 Units",
                "zone_id": "MER-ROOF-C4",
                "linked_tags": ["AHU-04"],
                "planned_finish": "2026-12-14",
                "float_days": 1,
                "status": "CRITICAL",
            },
            {
                "activity_id": "ACT-702",
                "title": "Energize Switchroom E1 UPS Feeder",
                "zone_id": "MER-ELEC-E1",
                "linked_tags": ["UPS-2B"],
                "planned_finish": "2026-12-18",
                "float_days": 3,
                "status": "IN_PROGRESS",
            },
        ],
        "warehouse": [
            {
                "inventory_id": "INV-701",
                "asset_tag": "AHU-04",
                "po_id": "PO-7101",
                "po_line": 1,
                "storage_zone_id": "MER-MECH-B1",
                "rack_or_bay": "BAY-M02-SKID",
                "status": "STAGED",
                "target_zone_id": "MER-ROOF-C4",
                "scheduled_activity_id": "ACT-701",
            },
        ],
    },
    {
        "project": {
            "project_id": "PROJ-AURORA-FAB",
            "name": "Aurora Semi — Cleanroom Fab 1",
            "location": "Dholera, IN",
        },
        "zones": [
            {
                "zone_id": "AUR-CLEAN-L2",
                "name": "ISO-5 Cleanroom Bay L2",
                "level": "Level 2",
                "sheet": "E-201",
                "rev": "Rev 5",
                "grid": "D2",
                "svg_file": "floorplans/E-201.svg",
                "pin_x": 420,
                "pin_y": 200,
            },
            {
                "zone_id": "AUR-SUBFAB-B1",
                "name": "Sub-Fab Vacuum & Exhaust Hall",
                "level": "Sub-Fab",
                "sheet": "M-301",
                "rev": "Rev 3",
                "grid": "B1",
                "svg_file": "floorplans/M-301.svg",
                "pin_x": 240,
                "pin_y": 230,
            },
            {
                "zone_id": "AUR-YARD-GAS",
                "name": "Bulk Gas Yard Pad 02",
                "level": "Ground Yard",
                "sheet": "YARD-01",
                "rev": "Rev 2",
                "grid": "C2",
                "svg_file": "floorplans/YARD-01.svg",
                "pin_x": 440,
                "pin_y": 195,
            },
        ],
        "po_lines": [
            {
                "po_id": "PO-8201",
                "vendor": "ABB Power Grids",
                "csi_division": "26 12 19",
                "po_status": "OPEN",
                "line_number": 1,
                "sku": "ABB-RESI-2500",
                "asset_tag": "XFMR-03",
                "model": "ABB Resibloc 2500kVA",
                "serial": "AB26XF303",
                "description": "2500kVA Cast-Resin Dry Type Transformer",
                "ordered_qty": 2,
                "previously_received_qty": 1,
                "unit": "EA",
                "expected_zone_id": "AUR-CLEAN-L2",
                "submittal_id": "SUB-8201",
                "expected_voltage": "480V",
            },
            {
                "po_id": "PO-8202",
                "vendor": "Edwards Vacuum",
                "csi_division": "23 35 16",
                "po_status": "IN_TRANSIT",
                "line_number": 1,
                "sku": "EDW-ZEN-02",
                "asset_tag": "SCRUB-02",
                "model": "Edwards Zenith Wet Scrubber",
                "serial": "ED26SC202",
                "description": "Point-of-Use Fab Abatement Scrubber",
                "ordered_qty": 3,
                "previously_received_qty": 0,
                "unit": "EA",
                "expected_zone_id": "AUR-SUBFAB-B1",
                "submittal_id": "SUB-8202",
                "expected_voltage": "480V",
            },
            {
                "po_id": "PO-8203",
                "vendor": "Atlas Copco",
                "csi_division": "22 63 13",
                "po_status": "OPEN",
                "line_number": 1,
                "sku": "AC-NGP-400",
                "asset_tag": "N2-SKID-01",
                "model": "Atlas Copco NGP 400+",
                "serial": "AC26N2001",
                "description": "High-Purity PSA Nitrogen Generation Skid",
                "ordered_qty": 1,
                "previously_received_qty": 0,
                "unit": "EA",
                "expected_zone_id": "AUR-YARD-GAS",
                "submittal_id": "SUB-8201",
                "expected_voltage": "480V",
            },
        ],
        "submittals": [
            {
                "submittal_id": "SUB-8201",
                "title": "Fab Cleanroom Dry Transformer & N2 Skid",
                "csi_division": "26 12 19",
                "status": "APPROVED",
                "page_count": 28,
                "key_specs": {"voltage": "480V", "short_circuit_kaic": "85 kAIC"},
            },
            {
                "submittal_id": "SUB-8202",
                "title": "Sub-Fab Abatement Wet Scrubber Units",
                "csi_division": "23 35 16",
                "status": "APPROVED_AS_NOTED",
                "page_count": 20,
                "key_specs": {"voltage": "480V", "exhaust_pressure": "-450 Pa static"},
            },
        ],
        "schedule": [
            {
                "activity_id": "ACT-801",
                "title": "Crane Set XFMR-03 into Cleanroom Bay L2",
                "zone_id": "AUR-CLEAN-L2",
                "linked_tags": ["XFMR-03"],
                "planned_finish": "2026-12-16",
                "float_days": 0,
                "status": "CRITICAL",
            },
            {
                "activity_id": "ACT-802",
                "title": "Anchor Bulk Gas Pad N2 Skid",
                "zone_id": "AUR-YARD-GAS",
                "linked_tags": ["N2-SKID-01"],
                "planned_finish": "2026-12-20",
                "float_days": 4,
                "status": "SCHEDULED",
            },
        ],
        "warehouse": [
            {
                "inventory_id": "INV-801",
                "asset_tag": "XFMR-03",
                "po_id": "PO-8201",
                "po_line": 1,
                "storage_zone_id": "AUR-YARD-GAS",
                "rack_or_bay": "YARD-CRATE-D2",
                "status": "STAGED",
                "target_zone_id": "AUR-CLEAN-L2",
                "scheduled_activity_id": "ACT-801",
            },
        ],
    },
    {
        "project": {
            "project_id": "PROJ-SAHYADRI-MED",
            "name": "Sahyadri Medical — ICU Wing B",
            "location": "Pune, IN",
        },
        "zones": [
            {
                "zone_id": "SAH-ICU-L4",
                "name": "Level 4 Surgical & ICU Core",
                "level": "Level 4",
                "sheet": "E-201",
                "rev": "Rev 2",
                "grid": "C1",
                "svg_file": "floorplans/E-201.svg",
                "pin_x": 360,
                "pin_y": 215,
            },
            {
                "zone_id": "SAH-PLANT-G1",
                "name": "Ground Hospital Standby Pad G1",
                "level": "Ground",
                "sheet": "YARD-01",
                "rev": "Rev 1",
                "grid": "B3",
                "svg_file": "floorplans/YARD-01.svg",
                "pin_x": 250,
                "pin_y": 205,
            },
        ],
        "po_lines": [
            {
                "po_id": "PO-9301",
                "vendor": "ASCO Power Technologies",
                "csi_division": "26 36 23",
                "po_status": "OPEN",
                "line_number": 1,
                "sku": "ASCO-7000-400A",
                "asset_tag": "ATS-ICU-01",
                "model": "ASCO Series 7000 400A",
                "serial": "AS26AT001",
                "description": "Closed-Transition Life-Safety Transfer Switch",
                "ordered_qty": 2,
                "previously_received_qty": 1,
                "unit": "EA",
                "expected_zone_id": "SAH-ICU-L4",
                "submittal_id": "SUB-9301",
                "expected_voltage": "415V",
            },
            {
                "po_id": "PO-9302",
                "vendor": "Cummins India",
                "csi_division": "26 32 13",
                "po_status": "IN_TRANSIT",
                "line_number": 1,
                "sku": "CM-QSK60-1500",
                "asset_tag": "GEN-MED-02",
                "model": "Cummins C1500 D5",
                "serial": "CM26GN002",
                "description": "1500kW Hospital Emergency Diesel Generator",
                "ordered_qty": 1,
                "previously_received_qty": 0,
                "unit": "EA",
                "expected_zone_id": "SAH-PLANT-G1",
                "submittal_id": "SUB-9301",
                "expected_voltage": "415V",
            },
        ],
        "submittals": [
            {
                "submittal_id": "SUB-9301",
                "title": "Hospital Life-Safety Power (ATS & Generator)",
                "csi_division": "26 36 23",
                "status": "APPROVED",
                "page_count": 24,
                "key_specs": {"voltage": "415V", "transfer_time": "< 10s NFPA 110 Level 1"},
            },
        ],
        "schedule": [
            {
                "activity_id": "ACT-901",
                "title": "Mount & Witness Test ICU ATS Panel",
                "zone_id": "SAH-ICU-L4",
                "linked_tags": ["ATS-ICU-01"],
                "planned_finish": "2026-12-15",
                "float_days": 0,
                "status": "CRITICAL",
            },
        ],
        "warehouse": [
            {
                "inventory_id": "INV-901",
                "asset_tag": "ATS-ICU-01",
                "po_id": "PO-9301",
                "po_line": 1,
                "storage_zone_id": "SAH-PLANT-G1",
                "rack_or_bay": "BAY-MED-R01",
                "status": "STAGED",
                "target_zone_id": "SAH-ICU-L4",
                "scheduled_activity_id": "ACT-901",
            },
        ],
    },
)


def _seed_bundle(
    store: SiteLensStore,
    *,
    project_data: dict[str, Any],
    zones: list[dict[str, Any]],
    pos: list[dict[str, Any]] | None = None,
    flat_po_lines: list[dict[str, Any]] | None = None,
    submittals: list[dict[str, Any]],
    schedule: list[dict[str, Any]],
    inventory: list[dict[str, Any]],
) -> None:
    project_id = str(project_data["project_id"])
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

        po_rows: list[
            tuple[str, str, str, str, str, int, str, str, str, str, str, int, int, str, str, str | None, str]
        ] = []
        if pos is not None:
            for po in pos:
                po_id = po["po_id"]
                for line in po["lines"]:
                    po_rows.append(
                        (
                            f"{po_id}:{line['line_number']}",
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
                        )
                    )
        elif flat_po_lines is not None:
            for line in flat_po_lines:
                po_id = line["po_id"]
                po_rows.append(
                    (
                        f"{po_id}:{line['line_number']}",
                        po_id,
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
                    )
                )

        for row in po_rows:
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
                    row[0],
                    project_id,
                    row[1],
                    row[2],
                    row[3],
                    row[4],
                    row[5],
                    row[6],
                    row[7],
                    row[8],
                    row[9],
                    row[10],
                    row[11],
                    row[12],
                    row[13],
                    row[14],
                    row[15],
                    row[16],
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


def seed_database(db_path: Path = DEFAULT_DB_PATH, data_dir: Path = DATA_DIR) -> SiteLensStore:
    """Load synthetic Project Horizon + companion demo site bundles idempotently into SQLite."""
    store = SiteLensStore(db_path)

    project_data: dict[str, Any] = json.loads((data_dir / "project.json").read_text(encoding="utf-8"))
    zones: list[dict[str, Any]] = json.loads((data_dir / "drawings_zones.json").read_text(encoding="utf-8"))
    pos: list[dict[str, Any]] = json.loads((data_dir / "purchase_orders.json").read_text(encoding="utf-8"))
    submittals: list[dict[str, Any]] = json.loads((data_dir / "submittals.json").read_text(encoding="utf-8"))
    schedule: list[dict[str, Any]] = json.loads((data_dir / "schedule.json").read_text(encoding="utf-8"))
    inventory: list[dict[str, Any]] = json.loads((data_dir / "warehouse_inventory.json").read_text(encoding="utf-8"))

    _seed_bundle(
        store,
        project_data=project_data,
        zones=zones,
        pos=pos,
        submittals=submittals,
        schedule=schedule,
        inventory=inventory,
    )

    with store._connect() as conn:
        for tbl in (
            "warehouse_inventory",
            "schedule_activities",
            "submittals",
            "po_lines",
            "drawing_zones",
            "projects",
        ):
            conn.execute(f"DELETE FROM {tbl} WHERE project_id = ?", ("PROJ-MERRIDIAN-T2",))

    for extra in EXTRA_SEED_BUNDLES:
        _seed_bundle(
            store,
            project_data=extra["project"],
            zones=extra["zones"],
            flat_po_lines=extra["po_lines"],
            submittals=extra["submittals"],
            schedule=extra["schedule"],
            inventory=extra["warehouse"],
        )

    return store


if __name__ == "__main__":
    from app.config import Settings

    target_db = Settings.from_env().db_path
    seed_database(target_db)
    print(f"Seeded SiteLens SQLite database at {target_db}")
