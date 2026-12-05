"""Strict Pydantic v2 schemas for SiteLens MCP tools and FastAPI endpoints."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

ToolStatus = Literal["OK", "ACTION_REQUIRED", "NEEDS_HUMAN_REVIEW", "NO_MATCH", "ERROR"]

VerdictType = Literal[
    "VERIFIED_MATCH",
    "WRONG_LOCATION_CRITICAL",
    "SPEC_MISMATCH",
    "DELIVERY_COMPLETE",
    "SHORT_SHIPMENT_HOLD",
    "WRONG_ITEM_HOLD",
    "ACTIONS_EXTRACTED",
    "CONTAINS_AMBIGUITIES_REVIEW",
    "LOCATED",
    "HANDOFF_RESOLVED",
    "AMBIGUOUS_HANDOFF",
    "UNMATCHED_FLAG",
    "NO_SYSTEM_ENTITIES_FOUND",
]


class Citation(BaseModel):
    """Source citation tracing a finding back to an authoritative project artifact."""

    source_type: Literal[
        "purchase_order",
        "drawing",
        "submittal",
        "schedule",
        "warehouse",
        "image_ocr",
        "audio_segment",
        "project_registry",
        "human_review",
    ]
    doc_id: str = Field(min_length=1)
    ref: str = Field(min_length=1)
    url_or_path: str | None = None


class Discrepancy(BaseModel):
    """Concrete mismatch discovered between site evidence and project records."""

    code: str = Field(min_length=1)
    severity: Literal["CRITICAL", "HIGH", "MEDIUM", "LOW"]
    observed: str
    expected: str
    estimated_rework_risk: str | None = None


class RecommendedAction(BaseModel):
    """Action proposed for site crew, warehouse lead, or Amber approval."""

    action: str = Field(min_length=1)
    target: str = Field(min_length=1)
    requires_approval: bool
    detail: str | None = None


class CandidateOption(BaseModel):
    """Candidate match returned when confidence or disambiguation requires human input."""

    entity_id: str = Field(min_length=1)
    entity_type: Literal["equipment", "po_line", "schedule_activity", "warehouse_item"]
    label: str = Field(min_length=1)
    score: float = Field(ge=0.0, le=1.0)
    zone_id: str | None = None
    po_id: str | None = None


class PrivacyAudit(BaseModel):
    """Proof that Track 02 privacy guardrails ran before storage or external inference."""

    faces_blurred: int = Field(ge=0, default=0)
    plates_blurred: int = Field(
        ge=0,
        default=0,
        description="Reserved counter; equipment nameplates remain sharp for OCR accuracy.",
    )
    pii_redacted: bool = True
    person_tracking_disabled: bool = True
    synthetic_actor_id: str | None = None


class Telemetry(BaseModel):
    """Per-run model, token, cost, and latency accounting."""

    models_used: list[str] = Field(min_length=1)
    input_tokens: int = Field(ge=0, default=0)
    output_tokens: int = Field(ge=0, default=0)
    estimated_cost_usd: float = Field(ge=0.0, default=0.0)
    latency_ms: int = Field(ge=0)
    mode: Literal["local", "hybrid"] = "local"


class SiteLensResponse(BaseModel):
    """Canonical structured JSON envelope shared across SiteLens MCP tools and REST endpoints."""

    request_id: str = Field(min_length=1)
    tool: str = Field(min_length=1)
    project_id: str = Field(min_length=1)
    status: ToolStatus
    verdict: VerdictType
    confidence: float = Field(ge=0.0, le=1.0)
    needs_human_review: bool
    handoff_id: str | None = None
    handoff_reason: str | None = None
    candidates: list[CandidateOption] = Field(default_factory=list)
    summary: str = Field(min_length=1)
    matched_entities: list[dict[str, Any]] = Field(default_factory=list)
    discrepancies: list[Discrepancy] = Field(default_factory=list)
    citations: list[Citation] = Field(min_length=1)
    recommended_actions: list[RecommendedAction] = Field(default_factory=list)
    privacy_audit: PrivacyAudit
    telemetry: Telemetry
    evidence_hash: str = Field(pattern=r"^sha256:[0-9a-f]{64}$")


class VerifyEquipmentRequest(BaseModel):
    """JSON body for equipment verification."""

    project_id: str = Field(default="PROJ-HORIZON-DC1", min_length=1, max_length=64)
    image_path_or_b64: str = Field(min_length=1, max_length=14_500_000)
    observed_zone_hint: str | None = Field(default=None, max_length=160)
    qr_text: str | None = Field(default=None, max_length=160)


class ReconcileDeliveryRequest(BaseModel):
    """JSON body for gate packing slip reconciliation."""

    project_id: str = Field(default="PROJ-HORIZON-DC1", min_length=1, max_length=64)
    slip_image_path_or_b64: str = Field(min_length=1, max_length=14_500_000)
    pallet_image_path_or_b64: str | None = Field(default=None, max_length=14_500_000)
    po_number_hint: str | None = Field(default=None, max_length=160)
    driver_id: str = Field(default="DRIVER-ANON", max_length=120)


class SiteWalkAudioRequest(BaseModel):
    """JSON body for synthetic site-walk audio processing."""

    project_id: str = Field(default="PROJ-HORIZON-DC1", min_length=1, max_length=64)
    audio_path_or_b64: str = Field(min_length=1, max_length=35_000_000)
    speaker_role: str = Field(default="SUPT-01", max_length=120)


class ResolveHandoffRequest(BaseModel):
    """JSON body for closing an ambiguous human handoff idempotently."""

    handoff_id: str = Field(min_length=1, max_length=64)
    selected_entity_id: str = Field(min_length=1, max_length=120)
    decision: Literal["APPROVE_MATCH", "REJECT_FLAG", "CONFIRM_LOCATION", "CONFIRM_ACTION"]
    reviewer_role: str = Field(default="PM-01", max_length=120)
    idempotency_key: str = Field(min_length=1, max_length=120)
    notes: str | None = Field(default=None, max_length=1000)


class ImportZoneInput(BaseModel):
    """Zone definition for custom project import."""

    zone_id: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=120)
    level: str = Field(default="Level 1", max_length=40)
    sheet: str = Field(default="M-101", max_length=32)
    rev: str = Field(default="Rev 1", max_length=24)
    grid: str = Field(default="A-1", max_length=24)
    svg_file: str = Field(default="M-401.svg", max_length=64)
    pin_x: int = Field(default=320, ge=0, le=1200)
    pin_y: int = Field(default=220, ge=0, le=800)


class ImportPoLineInput(BaseModel):
    """Purchase order line item for custom project import."""

    po_id: str = Field(min_length=1, max_length=64)
    vendor: str = Field(default="Approved Vendor", max_length=120)
    csi_division: str = Field(default="23", max_length=24)
    po_status: str = Field(default="OPEN", max_length=32)
    line_number: int = Field(default=1, ge=1)
    sku: str = Field(default="SKU-001", max_length=64)
    asset_tag: str = Field(min_length=1, max_length=64)
    model: str = Field(default="Model-Std", max_length=80)
    serial: str = Field(default="SN-TBD", max_length=80)
    description: str = Field(min_length=1, max_length=200)
    ordered_qty: int = Field(default=1, ge=1)
    previously_received_qty: int = Field(default=0, ge=0)
    unit: str = Field(default="EA", max_length=16)
    expected_zone_id: str = Field(min_length=1, max_length=64)
    submittal_id: str | None = None
    expected_voltage: str = Field(default="N/A", max_length=32)

    @model_validator(mode="after")
    def validate_received_qty(self) -> ImportPoLineInput:
        if self.previously_received_qty > self.ordered_qty:
            raise ValueError(
                f"PO line '{self.po_id}:{self.line_number}' has previously_received_qty "
                f"({self.previously_received_qty}) exceeding ordered_qty ({self.ordered_qty})."
            )
        return self


class ImportScheduleInput(BaseModel):
    """Schedule activity record for custom project import."""

    activity_id: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=140)
    zone_id: str = Field(min_length=1, max_length=64)
    linked_tags: list[str] = Field(default_factory=list)
    planned_finish: str = Field(default="2026-06-01", max_length=32)
    float_days: int = 0
    status: str = Field(default="IN_PROGRESS", max_length=32)


class ImportWarehouseInput(BaseModel):
    """Warehouse staging record for custom project import."""

    inventory_id: str = Field(min_length=1, max_length=64)
    asset_tag: str = Field(min_length=1, max_length=64)
    po_id: str = Field(min_length=1, max_length=64)
    po_line: int = Field(default=1, ge=1)
    storage_zone_id: str = Field(min_length=1, max_length=64)
    rack_or_bay: str = Field(default="BAY-01", max_length=48)
    status: str = Field(default="STAGED", max_length=32)
    target_zone_id: str = Field(min_length=1, max_length=64)
    scheduled_activity_id: str = Field(default="ACT-001", max_length=64)


class ImportSubmittalInput(BaseModel):
    """Optional technical submittal specification for custom project import."""

    submittal_id: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=140)
    csi_division: str = Field(default="23", max_length=24)
    status: str = Field(default="APPROVED", max_length=32)
    page_count: int = Field(default=1, ge=1)
    key_specs: dict[str, Any] = Field(default_factory=dict)


class ProjectImportRequest(BaseModel):
    """BYOD project bundle allowing field teams to register real POs, zones, and warehouse bins."""

    project_id: str = Field(min_length=2, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    name: str = Field(min_length=1, max_length=120)
    location: str = Field(default="Field Site", max_length=160)
    zones: list[ImportZoneInput] = Field(min_length=1, max_length=500)
    po_lines: list[ImportPoLineInput] = Field(min_length=1, max_length=500)
    schedule: list[ImportScheduleInput] = Field(default_factory=list, max_length=500)
    warehouse: list[ImportWarehouseInput] = Field(default_factory=list, max_length=500)
    submittals: list[ImportSubmittalInput] = Field(default_factory=list, max_length=500)

    @model_validator(mode="after")
    def validate_referential_integrity(self) -> ProjectImportRequest:
        zone_ids: set[str] = set()
        for zone in self.zones:
            if zone.zone_id in zone_ids:
                raise ValueError(f"Duplicate zone_id '{zone.zone_id}' in project import.")
            zone_ids.add(zone.zone_id)

        po_keys: set[tuple[str, int]] = set()
        for line in self.po_lines:
            key = (line.po_id, line.line_number)
            if key in po_keys:
                raise ValueError(f"Duplicate PO line '{line.po_id}:{line.line_number}' in project import.")
            po_keys.add(key)

        submittal_ids: set[str] = set()
        for sub in self.submittals:
            if sub.submittal_id in submittal_ids:
                raise ValueError(f"Duplicate submittal_id '{sub.submittal_id}' in project import.")
            submittal_ids.add(sub.submittal_id)

        activity_ids: set[str] = set()
        for act in self.schedule:
            if act.activity_id in activity_ids:
                raise ValueError(f"Duplicate activity_id '{act.activity_id}' in project import.")
            activity_ids.add(act.activity_id)
            if act.zone_id not in zone_ids:
                raise ValueError(
                    f"Schedule activity '{act.activity_id}' references unknown zone '{act.zone_id}'."
                )

        inventory_ids: set[str] = set()
        for inv in self.warehouse:
            if inv.inventory_id in inventory_ids:
                raise ValueError(f"Duplicate inventory_id '{inv.inventory_id}' in project import.")
            inventory_ids.add(inv.inventory_id)
            if inv.storage_zone_id not in zone_ids:
                raise ValueError(
                    f"Warehouse item '{inv.inventory_id}' references unknown storage zone '{inv.storage_zone_id}'."
                )
            if inv.target_zone_id not in zone_ids:
                raise ValueError(
                    f"Warehouse item '{inv.inventory_id}' references unknown target zone '{inv.target_zone_id}'."
                )

        for line in self.po_lines:
            if line.expected_zone_id not in zone_ids:
                raise ValueError(
                    f"PO line '{line.po_id}:{line.line_number}' references unknown zone '{line.expected_zone_id}'."
                )
            if line.submittal_id is not None and line.submittal_id.strip():
                if line.submittal_id not in submittal_ids:
                    raise ValueError(
                        f"PO line '{line.po_id}:{line.line_number}' references unknown submittal "
                        f"'{line.submittal_id}'."
                    )

        return self
