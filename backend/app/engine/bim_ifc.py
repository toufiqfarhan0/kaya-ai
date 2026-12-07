"""Real IFC4 BIM generator and parser powered by IfcOpenShell."""

from __future__ import annotations

import logging
import re
import tempfile
from pathlib import Path
from typing import Any

import ifcopenshell
import ifcopenshell.api.aggregate
import ifcopenshell.api.context
import ifcopenshell.api.geometry
import ifcopenshell.api.pset
import ifcopenshell.api.root
import ifcopenshell.api.spatial
import ifcopenshell.api.unit
import numpy as np

from app.db.store import SiteLensStore

logger = logging.getLogger("sitelens.bim")
_MAX_IFC_BYTES = 50 * 1024 * 1024


def _level_elevation_m(level_name: str, fallback_idx: int) -> float:
    low = level_name.lower()
    if "yard" in low or "ground" in low or "gate" in low or "warehouse" in low:
        return 0.0
    if "b1" in low or "basement" in low:
        return -4.5
    if "roof" in low or "penthouse" in low or "level 4" in low or "l4" in low:
        return 13.5
    m = re.search(r"(\d+)", low)
    if m:
        lvl = int(m.group(1))
        return max(0.0, (lvl - 1) * 4.5)
    return float(fallback_idx * 4.5)


def _ifc_class_for_tag(tag: str) -> str:
    up = tag.upper()
    if up.startswith("CH-"):
        return "IfcChiller"
    if up.startswith("GEN-"):
        return "IfcElectricGenerator"
    if up.startswith(("SWB-", "LP-", "ATS-")):
        return "IfcElectricDistributionBoard"
    if up.startswith(("PMP-", "PUMP-")):
        return "IfcPump"
    return "IfcBuildingElementProxy"


def _add_box_shape(
    ifc: ifcopenshell.file,
    body_ctx: Any,
    product: Any,
    *,
    x: float,
    y: float,
    z: float,
    dx: float,
    dy: float,
    dz: float,
) -> None:
    """Create extruded rectangular 3D IFC solid geometry positioned at (x, y, z) in meters."""
    ifcopenshell.api.geometry.edit_object_placement(
        ifc,
        product=product,
        matrix=np.array(
            [
                [1.0, 0.0, 0.0, float(x)],
                [0.0, 1.0, 0.0, float(y)],
                [0.0, 0.0, 1.0, float(z)],
                [0.0, 0.0, 0.0, 1.0],
            ],
            dtype=np.float64,
        ),
    )
    origin = ifc.createIfcCartesianPoint((0.0, 0.0, 0.0))
    dir_z = ifc.createIfcDirection((0.0, 0.0, 1.0))
    dir_x = ifc.createIfcDirection((1.0, 0.0, 0.0))
    axis = ifc.createIfcAxis2Placement3D(origin, dir_z, dir_x)
    rect_pos = ifc.createIfcAxis2Placement2D(
        ifc.createIfcCartesianPoint((0.0, 0.0)),
        ifc.createIfcDirection((1.0, 0.0)),
    )
    profile = ifc.createIfcRectangleProfileDef("AREA", None, rect_pos, float(dx), float(dy))
    solid = ifc.createIfcExtrudedAreaSolid(profile, axis, dir_z, float(dz))
    rep = ifc.createIfcShapeRepresentation(body_ctx, "Body", "SweptSolid", [solid])
    shape = ifc.createIfcProductDefinitionShape(None, None, [rep])
    product.Representation = shape


def generate_project_ifc(store: SiteLensStore, project_id: str) -> bytes:
    """Synthesize a real IFC4 BIM file representing the indexed project's storeys, zones, racks, and equipment."""
    if not store.project_exists(project_id):
        raise KeyError(f"Unknown project_id '{project_id}'")

    matching = [p for p in store.list_projects() if str(p.get("project_id")) == project_id]
    proj_info: dict[str, Any] = matching[0] if matching else {"project_id": project_id, "name": project_id}
    zones: list[dict[str, Any]] = store.get_zones(project_id)
    po_lines: list[dict[str, Any]] = store.get_po_lines(project_id)

    ifc = ifcopenshell.file(schema="IFC4")
    project = ifcopenshell.api.root.create_entity(ifc, ifc_class="IfcProject", name=str(proj_info["name"]))
    ifcopenshell.api.unit.assign_unit(ifc, length={"is_metric": True, "raw": "METRE"})

    model_ctx = ifcopenshell.api.context.add_context(ifc, context_type="Model")
    body_ctx = ifcopenshell.api.context.add_context(
        ifc, context_type="Model", context_identifier="Body", target_view="MODEL_VIEW", parent=model_ctx
    )

    site = ifcopenshell.api.root.create_entity(ifc, ifc_class="IfcSite", name=str(proj_info.get("location", "Site")))
    building = ifcopenshell.api.root.create_entity(ifc, ifc_class="IfcBuilding", name=str(project_id))
    ifcopenshell.api.aggregate.assign_object(ifc, relating_object=project, products=[site])
    ifcopenshell.api.aggregate.assign_object(ifc, relating_object=site, products=[building])

    # Group zones by storey and emit floor slabs + spaces
    level_order: list[str] = []
    for z in zones:
        lvl = str(z["level"])
        if lvl not in level_order:
            level_order.append(lvl)
    if not level_order:
        level_order = ["Level 1"]

    storey_map: dict[str, tuple[Any, float]] = {}
    for idx, lvl_name in enumerate(sorted(level_order, key=lambda n: _level_elevation_m(n, 1))):
        elev = _level_elevation_m(lvl_name, idx)
        storey = ifcopenshell.api.root.create_entity(ifc, ifc_class="IfcBuildingStorey", name=lvl_name)
        storey.Elevation = elev
        ifcopenshell.api.aggregate.assign_object(ifc, relating_object=building, products=[storey])

        slab = ifcopenshell.api.root.create_entity(ifc, ifc_class="IfcSlab", name=f"{lvl_name} Structural Slab")
        ifcopenshell.api.spatial.assign_container(ifc, relating_structure=storey, products=[slab])
        _add_box_shape(ifc, body_ctx, slab, x=0.0, y=0.0, z=elev - 0.3, dx=28.0, dy=16.0, dz=0.3)
        storey_map[lvl_name] = (storey, elev)

    zone_lookup: dict[str, dict[str, Any]] = {str(z["zone_id"]): z for z in zones}
    for z in zones:
        lvl_name = str(z["level"])
        storey, elev = storey_map[lvl_name]
        zx = (float(z.get("pin_x", 400)) / 800.0) * 20.0 - 10.0
        zy = (float(z.get("pin_y", 225)) / 450.0) * 11.0 - 5.5
        space = ifcopenshell.api.root.create_entity(
            ifc, ifc_class="IfcSpace", name=f"{z['zone_id']} - {z['name']}"
        )
        ifcopenshell.api.aggregate.assign_object(ifc, relating_object=storey, products=[space])
        _add_box_shape(ifc, body_ctx, space, x=zx, y=zy, z=elev, dx=5.2, dy=3.8, dz=0.22)

    for idx, po in enumerate(po_lines):
        tag = str(po["asset_tag"])
        exp_zone_id = str(po["expected_zone_id"])
        matched_zone = zone_lookup.get(exp_zone_id)
        lvl_name = str(matched_zone["level"]) if matched_zone else level_order[0]
        storey, elev = storey_map[lvl_name]
        base_x = ((float(matched_zone["pin_x"]) / 800.0) * 20.0 - 10.0) if matched_zone else 0.0
        base_y = ((float(matched_zone["pin_y"]) / 450.0) * 11.0 - 5.5) if matched_zone else 0.0
        offset_x = ((idx % 3) - 1) * 1.4
        offset_y = ((idx // 3) % 2) * 1.2

        ifc_cls = _ifc_class_for_tag(tag)
        elem = ifcopenshell.api.root.create_entity(ifc, ifc_class=ifc_cls, name=f"{tag} ({po['model']})")
        ifcopenshell.api.spatial.assign_container(ifc, relating_structure=storey, products=[elem])
        height_m = 2.4 if tag.startswith(("CH-", "GEN-", "SWB-")) else 1.6
        _add_box_shape(
            ifc,
            body_ctx,
            elem,
            x=base_x + offset_x,
            y=base_y + offset_y,
            z=elev + 0.22,
            dx=1.1,
            dy=0.9,
            dz=height_m,
        )
        pset = ifcopenshell.api.pset.add_pset(ifc, product=elem, name="Pset_SiteLensEquipment")
        ifcopenshell.api.pset.edit_pset(
            ifc,
            pset=pset,
            properties={
                "AssetTag": tag,
                "Model": str(po.get("model", "")),
                "Serial": str(po.get("serial", "")),
                "PurchaseOrder": f"{po.get('po_id', '')} L{po.get('line_number', '')}",
                "ExpectedZone": exp_zone_id,
                "ExpectedVoltage": str(po.get("expected_voltage", "N/A")),
            },
        )

    with tempfile.NamedTemporaryFile(suffix=".ifc", delete=False) as tmp:
        tmp_path = Path(tmp.name)
    try:
        ifc.write(str(tmp_path))
        return tmp_path.read_bytes()
    finally:
        tmp_path.unlink(missing_ok=True)


def parse_ifc_model_metadata(raw_bytes: bytes, filename: str = "uploaded.ifc") -> dict[str, Any]:
    """Parse an uploaded .ifc BIM file into storeys, spaces, and tagged MEP/equipment elements."""
    safe_name = Path(filename).name or "uploaded.ifc"
    if not raw_bytes:
        raise ValueError("Empty IFC upload; select a valid .ifc BIM file.")
    if len(raw_bytes) > _MAX_IFC_BYTES:
        raise ValueError("IFC model exceeds 50 MB limit.")
    head = raw_bytes[:512].decode("ascii", errors="ignore")
    if "ISO-10303-21" not in head:
        raise ValueError("Invalid STEP IFC header; upload a standard ISO-10303-21 (.ifc) file.")

    with tempfile.NamedTemporaryFile(suffix=".ifc", delete=False) as tmp:
        tmp.write(raw_bytes)
        tmp_path = Path(tmp.name)
    model: Any = None
    try:
        try:
            model = ifcopenshell.open(str(tmp_path))
        except Exception as exc:
            raise ValueError(f"Corrupted or unreadable IFC STEP file: {exc}") from exc
        buildings = [str(getattr(b, "Name", "") or "Building") for b in model.by_type("IfcBuilding")]
        storeys = [
            {
                "name": str(getattr(s, "Name", "") or "Level"),
                "elevation_m": float(getattr(s, "Elevation", 0.0) or 0.0),
            }
            for s in model.by_type("IfcBuildingStorey")
        ]
        spaces = [
            {"global_id": str(sp.GlobalId), "name": str(getattr(sp, "Name", "") or sp.GlobalId)}
            for sp in model.by_type("IfcSpace")
        ]
        equipment_types = (
            "IfcChiller",
            "IfcElectricGenerator",
            "IfcElectricDistributionBoard",
            "IfcPump",
            "IfcAirTerminalBox",
            "IfcFlowController",
            "IfcEnergyConversionDevice",
            "IfcBuildingElementProxy",
        )
        elements: list[dict[str, Any]] = []
        seen_guids: set[str] = set()
        for cls_name in equipment_types:
            for item in model.by_type(cls_name):
                gid = str(getattr(item, "GlobalId", ""))
                if gid in seen_guids:
                    continue
                seen_guids.add(gid)
                elements.append(
                    {
                        "global_id": gid,
                        "ifc_class": cls_name,
                        "name": str(getattr(item, "Name", "") or gid),
                    }
                )
        return {
            "filename": safe_name,
            "schema": str(model.schema),
            "building": buildings[0] if buildings else "Uploaded BIM",
            "storeys": storeys[:30],
            "space_count": len(spaces),
            "spaces": spaces[:50],
            "equipment_count": len(elements),
            "equipment": elements[:60],
        }
    finally:
        model = None
        tmp_path.unlink(missing_ok=True)
