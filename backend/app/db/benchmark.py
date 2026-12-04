"""Measure real per-workflow latency, cost, and verdict accuracy across all Project Horizon scenarios."""

from __future__ import annotations

import json
import tempfile
from pathlib import Path

from app.config import DATA_DIR, Settings
from app.db.seed import seed_database
from app.service import SiteLensService

EXPECTED_VERDICTS = {
    "ch4b_wrong_floor": "WRONG_LOCATION_CRITICAL",
    "gen01_verified": "VERIFIED_MATCH",
    "po4422_short_delivery": "SHORT_SHIPMENT_HOLD",
    "glare_ambiguous": "AMBIGUOUS_HANDOFF",
    "pmp999_unmatched": "UNMATCHED_FLAG",
    "sitewalk_audio": "CONTAINS_AMBIGUITIES_REVIEW",
}


def run_benchmark(mode: str = "local") -> dict[str, object]:
    with tempfile.TemporaryDirectory() as tmp:
        db_file = Path(tmp) / "bench.db"
        store = seed_database(db_file, DATA_DIR)
        base_settings = Settings.from_env(db_path_override=db_file)
        settings = (
            base_settings
            if mode == "hybrid" and base_settings.gemini_api_key
            else Settings(
                mode="local",
                gemini_api_key=None,
                gemini_vision_model=base_settings.gemini_vision_model,
                gemini_audio_model=base_settings.gemini_audio_model,
                db_path=db_file,
                data_dir=DATA_DIR,
            )
        )
        svc = SiteLensService(settings=settings, store=store)

        # Warm up RapidOCR once so steady-state latency reflects service runs
        _ = svc.run_demo_scenario("gen01_verified")

        rows: list[dict[str, object]] = []
        passed = 0
        for scenario, expected in EXPECTED_VERDICTS.items():
            res = svc.run_demo_scenario(scenario)
            ok = res.verdict == expected
            if ok:
                passed += 1
            rows.append(
                {
                    "scenario": scenario,
                    "tool": res.tool,
                    "expected": expected,
                    "actual": res.verdict,
                    "pass": ok,
                    "confidence": res.confidence,
                    "needs_human_review": res.needs_human_review,
                    "latency_ms": res.telemetry.latency_ms,
                    "cost_usd": res.telemetry.estimated_cost_usd,
                    "models": res.telemetry.models_used,
                }
            )

        loc = svc.locate_material(project_id="PROJ-HORIZON-DC1", query="SWB-M1")
        rows.append(
            {
                "scenario": "locate_swb_m1",
                "tool": loc.tool,
                "expected": "LOCATED",
                "actual": loc.verdict,
                "pass": loc.verdict == "LOCATED",
                "confidence": loc.confidence,
                "needs_human_review": loc.needs_human_review,
                "latency_ms": loc.telemetry.latency_ms,
                "cost_usd": loc.telemetry.estimated_cost_usd,
                "models": loc.telemetry.models_used,
            }
        )
        if loc.verdict == "LOCATED":
            passed += 1

        return {"passed": passed, "total": len(rows), "scenarios": rows}


if __name__ == "__main__":
    import os

    print(json.dumps(run_benchmark(mode=os.getenv("SITELENS_MODE", "local")), indent=2))
