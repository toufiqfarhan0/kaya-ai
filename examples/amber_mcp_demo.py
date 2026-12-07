"""Autonomous Amber MCP client demo for SiteLens (Track 02: Contextual Intelligence).

Spawns the official SiteLens MCP server over stdio, runs a multi-step job-site
inspection loop, and prints cited verdicts, confidence gates, zone context, and
idempotent human-handoff receipts.

Run from repo root:
    .\\.venv\\Scripts\\python.exe examples\\amber_mcp_demo.py
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
import tempfile
import uuid
from pathlib import Path
from typing import Any

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

REPO_ROOT = Path(__file__).resolve().parents[1]
FIXTURES = REPO_ROOT / "data" / "project_horizon" / "fixtures"


def _parse_tool_json(result: Any) -> Any:
    items = [json.loads(c.text) for c in result.content if getattr(c, "text", None)]
    if len(items) == 1:
        return items[0]
    return items


def _parse_tool_list(result: Any) -> list[dict[str, Any]]:
    raw = _parse_tool_json(result)
    if isinstance(raw, list):
        return [item for item in raw if isinstance(item, dict)]
    if isinstance(raw, dict):
        return [raw]
    return []


def _banner(step: str, title: str) -> None:
    print(f"\n=== [{step}] {title} ===")


async def main() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        demo_db = Path(tmp) / "amber_demo.db"
        env = dict(os.environ)
        env["PYTHONPATH"] = str(REPO_ROOT / "backend")
        env["SITELENS_DB_PATH"] = str(demo_db)
        env.setdefault("SITELENS_MODE", "local")

        params = StdioServerParameters(
            command=sys.executable,
            args=["-m", "app.mcp_server", "--transport", "stdio"],
            cwd=str(REPO_ROOT / "backend"),
            env=env,
        )

        async with stdio_client(params) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()
                tools_res = await session.list_tools()
                tool_names = ", ".join(t.name for t in tools_res.tools)
                print(f"Connected to SiteLens MCP ({len(tools_res.tools)} tools): {tool_names}")

                _banner("1", "Discover indexed construction jobsites (list_projects)")
                projects = _parse_tool_list(await session.call_tool("list_projects", {}))
                for proj in projects:
                    print(
                        f"  - {proj['project_id']}: {proj['name']} "
                        f"({proj.get('po_line_count', 0)} PO lines, {proj.get('zone_count', 0)} zones)"
                    )

                _banner("2", "Inspect Room 302 chiller nameplate (verify_site_equipment)")
                ch4b = _parse_tool_json(
                    await session.call_tool(
                        "verify_site_equipment",
                        {
                            "project_id": "PROJ-HORIZON-DC1",
                            "image_path_or_b64": str(FIXTURES / "ch4b_room302.png"),
                        },
                    )
                )
                print(
                    json.dumps(
                        {
                            "verdict": ch4b["verdict"],
                            "confidence": ch4b["confidence"],
                            "summary": ch4b["summary"],
                            "citations": ch4b["citations"][:3],
                            "evidence_hash": ch4b["evidence_hash"],
                        },
                        indent=2,
                    )
                )

                _banner("3", "Inspect schedule float & staging on L4-PENTHOUSE-N (get_zone_context)")
                zone_ctx = _parse_tool_json(
                    await session.call_tool(
                        "get_zone_context",
                        {"project_id": "PROJ-HORIZON-DC1", "zone_id": "L4-PENTHOUSE-N"},
                    )
                )
                print(
                    json.dumps(
                        {
                            "verdict": zone_ctx["verdict"],
                            "summary": zone_ctx["summary"],
                            "schedule_count": len(zone_ctx["matched_entities"][0].get("schedule_activities", [])),
                            "planned_po_count": len(zone_ctx["matched_entities"][0].get("planned_po_items", [])),
                        },
                        indent=2,
                    )
                )

                _banner("4", "Glare photo triggers 0.78 confidence human gate (verify_site_equipment)")
                glare = _parse_tool_json(
                    await session.call_tool(
                        "verify_site_equipment",
                        {
                            "project_id": "PROJ-HORIZON-DC1",
                            "image_path_or_b64": str(FIXTURES / "glare_unreadable.png"),
                        },
                    )
                )
                print(
                    json.dumps(
                        {
                            "verdict": glare["verdict"],
                            "confidence": glare["confidence"],
                            "needs_human_review": glare["needs_human_review"],
                            "handoff_id": glare["handoff_id"],
                            "handoff_reason": glare["handoff_reason"],
                        },
                        indent=2,
                    )
                )

                if glare.get("handoff_id"):
                    _banner("5", "Resolve & replay idempotently (resolve_human_handoff)")
                    idem = f"amber-demo-{uuid.uuid4().hex[:8]}"
                    args = {
                        "handoff_id": glare["handoff_id"],
                        "selected_entity_id": "REJECT_UNREADABLE_RETAKE",
                        "decision": "REJECT_FLAG",
                        "idempotency_key": idem,
                        "reviewer_role": "PM-01",
                        "notes": "Confirmed glare hold; crew requested retake.",
                    }
                    first = _parse_tool_json(await session.call_tool("resolve_human_handoff", args))
                    replay = _parse_tool_json(await session.call_tool("resolve_human_handoff", args))
                    print(
                        json.dumps(
                            {
                                "first_status": first["status"],
                                "first_hash": first["evidence_hash"],
                                "replay_hash": replay["evidence_hash"],
                                "idempotent_replay_exact": first["evidence_hash"] == replay["evidence_hash"],
                            },
                            indent=2,
                        )
                    )


if __name__ == "__main__":
    asyncio.run(main())
