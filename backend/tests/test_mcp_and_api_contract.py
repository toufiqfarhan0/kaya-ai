"""FastAPI endpoint tests and live MCP stdio protocol contract verification."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import jsonschema
from fastapi.testclient import TestClient
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

from app.config import DATA_DIR, REPO_ROOT, Settings
from app.db.seed import seed_database
from app.main import create_app


def test_fastapi_endpoints_and_multipart_upload(tmp_path: Path, response_schema: dict[str, Any]) -> None:
    db_file = tmp_path / "api_test.db"
    seed_database(db_file, DATA_DIR)
    app = create_app(
        Settings(
            mode="local",
            gemini_api_key=None,
            gemini_vision_model="gemini-2.5-flash",
            gemini_audio_model="gemini-2.5-flash",
            db_path=db_file,
            data_dir=DATA_DIR,
        )
    )
    client = TestClient(app)

    assert client.get("/api/v1/health").status_code == 200
    overview = client.get("/api/v1/project/PROJ-HORIZON-DC1/overview")
    assert overview.status_code == 200
    assert len(overview.json()["zones"]) == 6

    svg = client.get("/api/v1/floorplans/M-401.svg")
    assert svg.status_code == 200
    assert "image/svg+xml" in svg.headers["content-type"]
    assert "sandbox" in svg.headers.get("content-security-policy", "")
    assert svg.headers.get("x-content-type-options") == "nosniff"

    health = client.get("/api/v1/health")
    assert health.status_code == 200
    assert health.json()["projects_indexed"] >= 1

    demo = client.post("/api/v1/demo/ch4b_wrong_floor")
    assert demo.status_code == 200
    jsonschema.validate(instance=demo.json(), schema=response_schema)
    assert demo.json()["verdict"] == "WRONG_LOCATION_CRITICAL"

    img_bytes = (DATA_DIR / "fixtures" / "gen01_yard.png").read_bytes()
    upload = client.post(
        "/api/v1/verify-equipment/upload",
        files={"file": ("gen01_yard.png", img_bytes, "image/png")},
        data={"project_id": "PROJ-HORIZON-DC1"},
    )
    assert upload.status_code == 200
    jsonschema.validate(instance=upload.json(), schema=response_schema)
    assert upload.json()["verdict"] == "VERIFIED_MATCH"

    projects = client.get("/api/v1/projects")
    assert projects.status_code == 200
    assert any(p["project_id"] == "PROJ-HORIZON-DC1" for p in projects.json())

    custom_payload = {
        "project_id": "PROJ-BAYVIEW-02",
        "name": "Bayview Substation Expansion",
        "location": "Oakland, CA",
        "zones": [
            {
                "zone_id": "BAYVIEW-SWGR-01",
                "name": "Switchgear Bay 1",
                "level": "Level 1",
                "sheet": "E-101",
                "rev": "Rev 2",
                "grid": "B-2",
                "svg_file": "M-401.svg",
                "pin_x": 420,
                "pin_y": 240,
            }
        ],
        "po_lines": [
            {
                "po_id": "PO-9010",
                "vendor": "Pacific Switchgear",
                "asset_tag": "SWG-101",
                "description": "15kV Medium Voltage Switchgear Lineup",
                "ordered_qty": 1,
                "expected_zone_id": "BAYVIEW-SWGR-01",
                "expected_voltage": "480V",
            }
        ],
    }
    imported = client.post("/api/v1/projects/import", json=custom_payload)
    assert imported.status_code == 200
    assert imported.json()["project_id"] == "PROJ-BAYVIEW-02"
    assert imported.json()["po_line_count"] == 1

    custom_overview = client.get("/api/v1/project/PROJ-BAYVIEW-02/overview")
    assert custom_overview.status_code == 200
    assert len(custom_overview.json()["po_lines"]) == 1

    conflict = client.post(
        "/api/v1/projects/import",
        json={**custom_payload, "project_id": "PROJ-HORIZON-DC1"},
    )
    assert conflict.status_code == 409

    # ECC Security & Validation checks: arbitrary path traversal blocked, bad/empty uploads return 400
    traversal = client.post(
        "/api/v1/verify-equipment",
        json={"project_id": "PROJ-HORIZON-DC1", "image_path_or_b64": str(REPO_ROOT / ".env")},
    )
    assert traversal.status_code == 400

    bad_img = client.post(
        "/api/v1/verify-equipment/upload",
        files={"file": ("not_an_image.png", b"plain text", "image/png")},
        data={"project_id": "PROJ-HORIZON-DC1"},
    )
    assert bad_img.status_code == 400

    empty_img = client.post(
        "/api/v1/verify-equipment/upload",
        files={"file": ("empty.png", b"", "image/png")},
        data={"project_id": "PROJ-HORIZON-DC1"},
    )
    assert empty_img.status_code == 400

    unknown_proj = client.get("/api/v1/locate-material?project_id=NO-SUCH-PROJ&query=CH-4B")
    assert unknown_proj.status_code == 404


async def test_live_mcp_stdio_server_lists_and_runs_tools(tmp_path: Path, response_schema: dict[str, Any]) -> None:
    db_file = tmp_path / "mcp_test.db"
    seed_database(db_file, DATA_DIR)

    params = StdioServerParameters(
        command=sys.executable,
        args=["-m", "app.mcp_server", "--transport", "stdio"],
        cwd=str(REPO_ROOT / "backend"),
        env={
            "SITELENS_DB_PATH": str(db_file),
            "SITELENS_MODE": "local",
            "PYTHONPATH": str(REPO_ROOT / "backend"),
        },
    )

    async with stdio_client(params) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()
            tools_res = await session.list_tools()
            tool_names = {t.name for t in tools_res.tools}
            assert len(tool_names) == 7
            assert {
                "verify_site_equipment",
                "reconcile_gate_delivery",
                "process_site_walk_audio",
                "locate_material",
                "resolve_human_handoff",
                "get_zone_context",
                "list_projects",
            } == tool_names

            zone_res = await session.call_tool(
                "get_zone_context",
                {"project_id": "PROJ-HORIZON-DC1", "zone_id": "L2-ELEC-201"},
            )
            assert not zone_res.is_error
            zone_payload = json.loads(zone_res.content[0].text)  # type: ignore[union-attr]
            jsonschema.validate(instance=zone_payload, schema=response_schema)
            assert zone_payload["verdict"] == "LOCATED"
            assert zone_payload["matched_entities"][0]["zone_id"] == "L2-ELEC-201"
            assert len(zone_payload["matched_entities"][0]["planned_po_items"]) >= 1

            verify_res = await session.call_tool(
                "verify_site_equipment",
                {
                    "project_id": "PROJ-HORIZON-DC1",
                    "image_path_or_b64": str(DATA_DIR / "fixtures" / "ch4b_room302.png"),
                },
            )
            assert not verify_res.is_error
            payload = json.loads(verify_res.content[0].text)  # type: ignore[union-attr]
            jsonschema.validate(instance=payload, schema=response_schema)
            assert payload["verdict"] == "WRONG_LOCATION_CRITICAL"

            loc_res = await session.call_tool(
                "locate_material",
                {"project_id": "PROJ-HORIZON-DC1", "query_tag_or_serial": "CH-4B"},
            )
            assert not loc_res.is_error
            loc_payload = json.loads(loc_res.content[0].text)  # type: ignore[union-attr]
            jsonschema.validate(instance=loc_payload, schema=response_schema)
            assert loc_payload["verdict"] == "LOCATED"
