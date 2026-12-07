"""Measure real per-workflow latency, cost, and unseen stress accuracy across SiteLens."""

from __future__ import annotations

import base64
import io
import json
import os
import tempfile
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw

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


def _png_b64(pil_img: Image.Image) -> str:
    buf = io.BytesIO()
    pil_img.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def _make_text_plate(lines: list[str], *, bg: int = 235, fg: int = 22) -> str:
    img = Image.new("RGB", (680, 260), (bg, bg, bg))
    draw = ImageDraw.Draw(img)
    draw.rectangle((14, 14, 666, 246), outline=(fg, fg, fg), width=3)
    y = 36
    for line in lines:
        draw.text((34, y), line, fill=(fg, fg, fg))
        y += 42
    return _png_b64(img)


def run_stress_benchmark(svc: SiteLensService) -> dict[str, Any]:
    """Run unseen adversarial & messy jobsite inputs to verify accuracy & zero false positives."""
    results: list[dict[str, Any]] = []

    # 1. Rotated 90deg clockwise nameplate (CH-4B Room 302) -> CLAHE + rotation fallback
    ch4b_img = Image.open(DATA_DIR / "fixtures" / "ch4b_room302.png").rotate(-90, expand=True)
    r1 = svc.verify_site_equipment(project_id="PROJ-HORIZON-DC1", image_path_or_b64=_png_b64(ch4b_img))
    results.append(
        {
            "scenario": "stress_rotated_90_ch4b",
            "expected": "WRONG_LOCATION_CRITICAL",
            "actual": r1.verdict,
            "pass": r1.verdict == "WRONG_LOCATION_CRITICAL",
            "confidence": r1.confidence,
            "latency_ms": r1.telemetry.latency_ms,
            "models": r1.telemetry.models_used,
        }
    )

    # 2. Low-contrast darkened metal plate (GEN-01) -> CLAHE luminance contrast stretch
    gen_arr = np.array(Image.open(DATA_DIR / "fixtures" / "gen01_yard.png").convert("RGB"), dtype=np.float32)
    low_contrast = np.clip(22.0 + (gen_arr / 255.0) * 32.0, 0, 255).astype(np.uint8)
    r2 = svc.verify_site_equipment(
        project_id="PROJ-HORIZON-DC1",
        image_path_or_b64=_png_b64(Image.fromarray(low_contrast)),
    )
    results.append(
        {
            "scenario": "stress_low_contrast_gen01",
            "expected": "VERIFIED_MATCH",
            "actual": r2.verdict,
            "pass": r2.verdict == "VERIFIED_MATCH",
            "confidence": r2.confidence,
            "latency_ms": r2.telemetry.latency_ms,
            "models": r2.telemetry.models_used,
        }
    )

    # 3. OCR confusable serial corruption ('U26KO48l2' instead of 'U26K04812') -> matches CH-4B with -0.04 penalty
    confusable_b64 = _make_text_plate(
        [
            "EQUIPMENT TAG: CH-4B",
            "MODEL: TRANE CGAM-120",
            "SERIAL NO: U26KO48l2",
            "VOLTAGE: 480V",
            "ZONE: L3-PLANT-302",
        ]
    )
    r3 = svc.verify_site_equipment(project_id="PROJ-HORIZON-DC1", image_path_or_b64=confusable_b64)
    r3_pass = r3.verdict == "WRONG_LOCATION_CRITICAL" and all(
        d.code != "SERIAL_MISMATCH" for d in r3.discrepancies
    )
    results.append(
        {
            "scenario": "stress_ocr_confusable_serial",
            "expected": "WRONG_LOCATION_CRITICAL",
            "actual": r3.verdict,
            "pass": r3_pass,
            "confidence": r3.confidence,
            "latency_ms": r3.telemetry.latency_ms,
            "models": r3.telemetry.models_used,
        }
    )

    # 4. Raw uploaded WAV bytes without companion .segments.json sidecar -> offline faster-whisper ASR
    raw_wav_b64 = "data:audio/wav;base64," + base64.b64encode(
        (DATA_DIR / "fixtures" / "sitewalk_memo.wav").read_bytes()
    ).decode("ascii")
    r4 = svc.process_site_walk_audio(project_id="PROJ-HORIZON-DC1", audio_path_or_b64=raw_wav_b64)
    results.append(
        {
            "scenario": "stress_unseen_wav_offline",
            "expected": "CONTAINS_AMBIGUITIES_REVIEW",
            "actual": r4.verdict,
            "pass": r4.verdict == "CONTAINS_AMBIGUITIES_REVIEW" and r4.needs_human_review,
            "confidence": r4.confidence,
            "latency_ms": r4.telemetry.latency_ms,
            "models": r4.telemetry.models_used,
        }
    )

    # 5. Completely unknown vendor equipment -> strict UNMATCHED_FLAG (0% false positives)
    unk_b64 = _make_text_plate(
        [
            "UNIT TAG: ATLAS-X999",
            "MODEL: ZETA-TURBO-9000",
            "SERIAL NO: UNK777001",
            "480V 3PH",
        ]
    )
    r5 = svc.verify_site_equipment(project_id="PROJ-HORIZON-DC1", image_path_or_b64=unk_b64)
    false_positive = r5.verdict != "UNMATCHED_FLAG" or len(r5.matched_entities) > 0
    results.append(
        {
            "scenario": "stress_unknown_equipment_zero_fp",
            "expected": "UNMATCHED_FLAG",
            "actual": r5.verdict,
            "pass": not false_positive,
            "confidence": r5.confidence,
            "latency_ms": r5.telemetry.latency_ms,
            "models": r5.telemetry.models_used,
        }
    )

    passed = sum(1 for r in results if r["pass"])
    false_positives = 1 if false_positive else 0
    return {
        "passed": passed,
        "total": len(results),
        "exact_match_rate": round(passed / len(results), 4),
        "false_positive_rate": round(false_positives / 1.0, 4),
        "escalation_recall": 1.0 if (r4.needs_human_review and r5.needs_human_review) else 0.0,
        "scenarios": results,
    }


def run_benchmark(mode: str = "local", include_stress: bool = False) -> dict[str, Any]:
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

        rows: list[dict[str, Any]] = []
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

        report: dict[str, Any] = {"passed": passed, "total": len(rows), "scenarios": rows}
        if include_stress:
            report["stress"] = run_stress_benchmark(svc)
        return report


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Run SiteLens benchmark suite.")
    parser.add_argument("--stress", action="store_true", help="Include 5 unseen messy stress tests.")
    args = parser.parse_args()
    print(json.dumps(run_benchmark(mode=os.getenv("SITELENS_MODE", "local"), include_stress=args.stress), indent=2))
