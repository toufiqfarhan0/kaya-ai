"""Shared application service layer invoked identically by MCP tools and FastAPI."""

from __future__ import annotations

import time
import uuid
from pathlib import Path

from app.config import MAX_IMAGE_BYTES, Settings, resolve_safe_fixture_path
from app.db.seed import SEEDED_PROJECT_IDS, seed_database
from app.db.store import SiteLensStore
from app.engine.bim_ifc import generate_project_ifc, parse_ifc_model_metadata
from app.engine.confidence import compute_evidence_hash
from app.engine.delivery_reconciler import reconcile_delivery
from app.engine.sitewalk_mapper import map_site_walk
from app.engine.spatial_checker import verify_equipment
from app.engine.warehouse_locator import (
    locate_warehouse_material,
    resolve_handoff_action,
)
from app.engine.zone_context import build_zone_context
from app.extractors.audio_extractor import extract_audio_observation
from app.extractors.pdf_extractor import extract_pdf_delivery_observation, parse_submittal_pdf
from app.extractors.vision_extractor import (
    extract_delivery_observation,
    extract_equipment_observation,
    load_input_bytes,
)
from app.models.schemas import (
    Citation,
    PrivacyAudit,
    RecommendedAction,
    ResolveHandoffRequest,
    SiteLensResponse,
    Telemetry,
)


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
                if any(not self.store.project_exists(pid) for pid in SEEDED_PROJECT_IDS):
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
        stripped = slip_image_path_or_b64.strip()
        is_pdf_uri = stripped.lower().startswith("data:application/pdf") or stripped.lower().endswith(".pdf")
        if is_pdf_uri:
            raw_bytes, src_label = load_input_bytes(
                stripped,
                max_bytes=25 * 1024 * 1024,
                fixtures_root=self.settings.data_dir / "fixtures",
            )
            obs = extract_pdf_delivery_observation(
                self.settings,
                pdf_bytes=raw_bytes,
                source_label=src_label if src_label.lower().endswith(".pdf") else "packing_slip.pdf",
                po_number_hint=po_number_hint,
                driver_id=driver_id,
            )
        else:
            raw_bytes_probe: bytes | None = None
            if not stripped.startswith("data:image/"):
                cand = resolve_safe_fixture_path(stripped, self.settings.data_dir / "fixtures")
                if cand is not None and cand.suffix.lower() == ".pdf":
                    raw_bytes_probe = cand.read_bytes()
            if raw_bytes_probe is not None and raw_bytes_probe.lstrip().startswith(b"%PDF-"):
                obs = extract_pdf_delivery_observation(
                    self.settings,
                    pdf_bytes=raw_bytes_probe,
                    source_label=Path(stripped).name,
                    po_number_hint=po_number_hint,
                    driver_id=driver_id,
                )
            else:
                if len(stripped) > 0 and stripped.startswith("data:image/"):
                    _ = MAX_IMAGE_BYTES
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

    def generate_project_bim_ifc(self, project_id: str) -> bytes:
        return generate_project_ifc(self.store, project_id)

    def inspect_uploaded_bim(self, raw_bytes: bytes, filename: str) -> dict[str, object]:
        return parse_ifc_model_metadata(raw_bytes, filename=filename)

    def parse_submittal_document(self, raw_bytes: bytes, source_label: str) -> dict[str, object]:
        return parse_submittal_pdf(raw_bytes, source_label=source_label)

    def _build_whisper_prompt(self, project_id: str) -> str | None:
        """Build a compact project-scoped Whisper initial prompt from PO tags and drawing zones."""
        if not self.store.project_exists(project_id):
            return None
        po_lines = self.store.get_po_lines(project_id)
        zones = self.store.get_zones(project_id)
        tags = list(dict.fromkeys(str(p.get("asset_tag") or "").strip() for p in po_lines if p.get("asset_tag")))
        zids = list(dict.fromkeys(str(z.get("zone_id") or "").strip() for z in zones if z.get("zone_id")))
        lvls = list(dict.fromkeys(str(z.get("level") or "").strip() for z in zones if z.get("level")))
        pos = list(dict.fromkeys(str(p.get("po_id") or "").strip() for p in po_lines if p.get("po_id")))
        unique_tokens = list(dict.fromkeys([*tags[:8], *zids[:4], *lvls[:3], *pos]))[:16]
        if not unique_tokens:
            return None
        return f"Construction site walk: {', '.join(unique_tokens)}."

    def process_site_walk_audio(
        self,
        *,
        project_id: str,
        audio_path_or_b64: str,
        speaker_role: str = "SUPT-01",
    ) -> SiteLensResponse:
        t0 = time.perf_counter()
        initial_prompt = self._build_whisper_prompt(project_id)
        obs = extract_audio_observation(
            self.settings,
            audio_path_or_b64=audio_path_or_b64,
            initial_prompt=initial_prompt,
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

    def get_zone_context(self, project_id: str, zone_id: str) -> SiteLensResponse:
        """Assemble full staged/planned/schedule/sibling context for a project zone."""
        t0 = time.perf_counter()
        request_id = f"sl_{uuid.uuid4().hex[:12]}"
        models = ["deterministic-entity-linker-v1"]
        privacy = PrivacyAudit(pii_redacted=False, person_tracking_disabled=True)

        if not self.store.project_exists(project_id):
            elapsed_ms = max(1, int((time.perf_counter() - t0) * 1000))
            return SiteLensResponse(
                request_id=request_id,
                tool="get_zone_context",
                project_id=project_id,
                status="NO_MATCH",
                verdict="UNMATCHED_FLAG",
                confidence=0.0,
                needs_human_review=True,
                handoff_reason=f"Unknown project_id '{project_id}'.",
                summary=f"Project '{project_id}' does not exist in SiteLens registry.",
                citations=[
                    Citation(
                        source_type="project_registry",
                        doc_id="projects",
                        ref=f"Lookup failed for project_id={project_id}",
                    )
                ],
                privacy_audit=privacy,
                telemetry=Telemetry(models_used=models, latency_ms=elapsed_ms, mode="local"),
                evidence_hash=compute_evidence_hash(
                    {"request_id": request_id, "project_id": project_id, "zone_id": zone_id}
                ),
            )

        zone = self.store.get_zone(project_id, zone_id)
        if zone is None:
            elapsed_ms = max(1, int((time.perf_counter() - t0) * 1000))
            return SiteLensResponse(
                request_id=request_id,
                tool="get_zone_context",
                project_id=project_id,
                status="NO_MATCH",
                verdict="UNMATCHED_FLAG",
                confidence=0.0,
                needs_human_review=True,
                handoff_reason=f"Zone '{zone_id}' not found in project '{project_id}'.",
                summary=f"Zone '{zone_id}' does not exist in project '{project_id}'.",
                citations=[
                    Citation(
                        source_type="drawing",
                        doc_id=zone_id,
                        ref=f"Zone lookup failed in {project_id}",
                    )
                ],
                privacy_audit=privacy,
                telemetry=Telemetry(models_used=models, latency_ms=elapsed_ms, mode="local"),
                evidence_hash=compute_evidence_hash(
                    {"request_id": request_id, "project_id": project_id, "zone_id": zone_id}
                ),
            )

        ctx = build_zone_context(self.store, project_id, str(zone["zone_id"]))
        cites: list[Citation] = [
            Citation(
                source_type="drawing",
                doc_id=str(zone["sheet"]),
                ref=f"{zone['zone_id']} ({zone['name']}, Grid {zone['grid']})",
                url_or_path=str(zone["svg_file"]),
            )
        ]
        for w in ctx["staged_here"][:3]:
            cites.append(
                Citation(
                    source_type="warehouse",
                    doc_id=str(w["inventory_id"]),
                    ref=f"{w['asset_tag']} at {w['rack_or_bay']} ({w['status']})",
                )
            )
        for po in ctx["planned_po_items"][:3]:
            cites.append(
                Citation(
                    source_type="purchase_order",
                    doc_id=str(po["po_id"]),
                    ref=f"Line {po['line_number']} ({po['asset_tag']}, status={po['po_status']})",
                )
            )
        for act in ctx["schedule_activities"][:3]:
            cites.append(
                Citation(
                    source_type="schedule",
                    doc_id=str(act["activity_id"]),
                    ref=f"{act['title']} (status={act['status']}, float={act['float_days']}d)",
                )
            )

        actions: list[RecommendedAction] = []
        at_risk = [a for a in ctx["schedule_activities"] if str(a.get("status", "")).upper() in {"CRITICAL", "AT_RISK"}]
        if at_risk:
            act_ids = ", ".join(str(a["activity_id"]) for a in at_risk[:3])
            actions.append(
                RecommendedAction(
                    action="PRIORITIZE_ZONE_READINESS",
                    target=str(zone["zone_id"]),
                    requires_approval=False,
                    detail=f"Schedule activities at risk in {zone['zone_id']}: {act_ids}.",
                )
            )

        elapsed_ms = max(1, int((time.perf_counter() - t0) * 1000))
        return SiteLensResponse(
            request_id=request_id,
            tool="get_zone_context",
            project_id=project_id,
            status="OK",
            verdict="LOCATED",
            confidence=1.0,
            needs_human_review=False,
            summary=(
                f"Zone {ctx['zone_id']} ({ctx['zone_name']}, {ctx['sheet']} Grid {ctx['grid']}): "
                f"{len(ctx['staged_here'])} staged item(s), {len(ctx['planned_po_items'])} planned PO item(s), "
                f"{len(ctx['schedule_activities'])} schedule activity(ies)."
            ),
            matched_entities=[{"entity_type": "zone_context", **ctx}],
            citations=cites,
            recommended_actions=actions,
            privacy_audit=privacy,
            telemetry=Telemetry(models_used=models, latency_ms=elapsed_ms, mode="local"),
            evidence_hash=compute_evidence_hash(
                {"request_id": request_id, "project_id": project_id, "zone_id": ctx["zone_id"]}
            ),
        )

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
