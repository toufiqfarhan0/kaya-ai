"""Shared zone contextual awareness builder ('what is around it and planned next')."""

from __future__ import annotations

from typing import Any

from app.db.store import SiteLensStore


def build_zone_context(
    store: SiteLensStore,
    project_id: str,
    zone_id: str,
) -> dict[str, Any]:
    """Assemble staged materials, expected PO deliveries, active schedule, and nearby sheet zones."""
    zone = store.get_zone(project_id, zone_id)
    warehouse_items = store.get_warehouse_items(project_id)
    po_lines = store.get_po_lines(project_id)
    schedule = store.get_schedule_activities(project_id)
    all_zones = store.get_zones(project_id)

    staged_here = [
        {
            "inventory_id": w["inventory_id"],
            "asset_tag": w["asset_tag"],
            "po_id": w["po_id"],
            "rack_or_bay": w["rack_or_bay"],
            "status": w["status"],
            "target_zone_id": w["target_zone_id"],
            "scheduled_activity_id": w["scheduled_activity_id"],
        }
        for w in warehouse_items
        if str(w.get("storage_zone_id", "")).upper() == zone_id.upper()
    ]

    planned_po_items = [
        {
            "po_id": r["po_id"],
            "line_number": r["line_number"],
            "asset_tag": r["asset_tag"],
            "description": r["description"],
            "ordered_qty": r["ordered_qty"],
            "previously_received_qty": r["previously_received_qty"],
            "po_status": r["po_status"],
        }
        for r in po_lines
        if str(r.get("expected_zone_id", "")).upper() == zone_id.upper()
    ]

    schedule_activities = [
        {
            "activity_id": a["activity_id"],
            "title": a["title"],
            "status": a["status"],
            "float_days": a["float_days"],
            "planned_finish": a["planned_finish"],
        }
        for a in schedule
        if str(a.get("zone_id", "")).upper() == zone_id.upper()
    ]

    sibling_sheet_zones: list[dict[str, Any]] = []
    if zone is not None:
        sheet = str(zone.get("sheet", ""))
        for z in all_zones:
            if str(z.get("sheet", "")) == sheet and str(z.get("zone_id", "")) != str(zone.get("zone_id", "")):
                sibling_sheet_zones.append(
                    {
                        "zone_id": z["zone_id"],
                        "name": z["name"],
                        "grid": z["grid"],
                        "pin_x": z["pin_x"],
                        "pin_y": z["pin_y"],
                    }
                )

    return {
        "zone_id": zone["zone_id"] if zone else zone_id,
        "zone_name": zone["name"] if zone else zone_id,
        "level": zone["level"] if zone else "",
        "sheet": zone["sheet"] if zone else "",
        "grid": zone["grid"] if zone else "",
        "staged_here": staged_here,
        "planned_po_items": planned_po_items,
        "schedule_activities": schedule_activities,
        "sibling_sheet_zones": sibling_sheet_zones,
    }
