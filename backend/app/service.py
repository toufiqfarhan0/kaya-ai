"""Shared application service layer invoked identically by MCP tools and FastAPI."""

from __future__ import annotations

import time
from pathlib import Path

from app.config import Settings
from app.db.seed import seed_database
from app.db.store import SiteLensStore
from app.engine.delivery_reconciler import reconcile_delivery
from app.engine.sitewalk_mapper import map_site_walk
from app.engine.spatial_checker import verify_equipment
from app.engine.warehouse_locator import (
    locate_warehouse_material,
    resolve_handoff_action,
)
from app.extractors.audio_extractor import extract_audio_observation
from app.extractors.vision_extractor import (
    extract_delivery_observation,
    extract_equipment_observation,
)
from app.models.schemas import ResolveHandoffRequest, SiteLensResponse


class SiteLensService:
    """Stateless-per-call coordinator backed by SQLite truth store."""

    def __init__(self, settings: Settings | None = None, store: SiteLensStore | None = None) -> None:
        self.settings = settings or Settings.from_env()
        if store is not None:
            self.store = store
        else:
            if not self.settings.db_path.exists():
                self.store = seed_database(self.settings.db_path, self.settings.data_dir)
            else:
                self.store = SiteLensStore(self.settings.db_path)
                if not self.store.project_exists("PROJ-HORIZON-DC1"):
                    self.store = seed_database(self.settings.db_path, self.settings.data_dir)

    def verify_site_equipment(
        self,
        *,
        project_id: str,
        image_path_or_b64: str,
        observed_zone_hint: str | None = None,
        qr_text: str | None = None,
    ) -> SiteLensResponse:
        t0 = time.perf_counter()
        obs = extract_equipment_observation(
            self.settings,
            image_path_or_b64=image_path_or_b64,
            observed_zone_hint=observed_zone_hint,
            qr_text=qr_text,
        )
        elapsed_ms = max(1, int((time.perf_counter() - t0) * 1000))
        return verify_equipment(
            self.store,
            project_id=project_id,
            observation=obs,
            latency_ms=elapsed_ms,
        )

    def reconcile_gate_delivery(
        self,
        *,
        project_id: str,
        slip_image_path_or_b64: str,
        po_number_hint: str | None = None,
        driver_id: str = "DRIVER-ANON",
    ) -> SiteLensResponse:
        t0 = time.perf_counter()
        obs = extract_delivery_observation(
            self.settings,
            slip_image_path_or_b64=slip_image_path_or_b64,
            po_number_hint=po_number_hint,
            driver_id=driver_id,
        )
        elapsed_ms = max(1, int((time.perf_counter() - t0) * 1000))
        return reconcile_delivery(
            self.store,
            project_id=project_id,
            observation=obs,
            latency_ms=elapsed_ms,
        )

    def process_site_walk_audio(
        self,
        *,
        project_id: str,
        audio_path_or_b64: str,
        speaker_role: str = "SUPT-01",
    ) -> SiteLensResponse:
        t0 = time.perf_counter()
        obs = extract_audio_observation(
            self.settings,
            audio_path_or_b64=audio_path_or_b64,
        )
        elapsed_ms = max(1, int((time.perf_counter() - t0) * 1000))
        return map_site_walk(
            self.store,
            project_id=project_id,
            observation=obs,
            speaker_role=speaker_role,
            latency_ms=elapsed_ms,
        )

    def locate_material(
        self,
        *,
        project_id: str,
        query: str,
    ) -> SiteLensResponse:
        t0 = time.perf_counter()
        resp = locate_warehouse_material(
            self.store,
            project_id=project_id,
            query=query,
            latency_ms=1,
        )
        resp.telemetry.latency_ms = max(1, int((time.perf_counter() - t0) * 1000))
        return resp

    def resolve_human_handoff(self, req: ResolveHandoffRequest) -> SiteLensResponse:
        t0 = time.perf_counter()
        resp = resolve_handoff_action(self.store, req, latency_ms=1)
        resp.telemetry.latency_ms = max(1, int((time.perf_counter() - t0) * 1000))
        return resp

    def run_demo_scenario(self, scenario_id: str) -> SiteLensResponse:
        """Execute a live pipeline against a real synthetic Project Horizon fixture."""
        fixtures = self.settings.data_dir / "fixtures"
        mapping: dict[str, Path] = {
            "ch4b_wrong_floor": fixtures / "ch4b_room302.png",
            "gen01_verified": fixtures / "gen01_yard.png",
            "po4422_short_delivery": fixtures / "po4422_slip_short.png",
            "glare_ambiguous": fixtures / "glare_unreadable.png",
            "pmp999_unmatched": fixtures / "pmp999_unknown.png",
            "sitewalk_audio": fixtures / "sitewalk_memo.wav",
        }
        if scenario_id not in mapping:
            raise KeyError(f"Unknown demo scenario '{scenario_id}'")
        path = mapping[scenario_id]
        if scenario_id == "po4422_short_delivery":
            return self.reconcile_gate_delivery(
                project_id="PROJ-HORIZON-DC1",
                slip_image_path_or_b64=str(path),
                driver_id="DRIVER-07",
            )
        if scenario_id == "sitewalk_audio":
            return self.process_site_walk_audio(
                project_id="PROJ-HORIZON-DC1",
                audio_path_or_b64=str(path),
                speaker_role="SUPT-01",
            )
        return self.verify_site_equipment(
            project_id="PROJ-HORIZON-DC1",
            image_path_or_b64=str(path),
        )
