"""Strict Pydantic v2 schemas for SiteLens MCP tools and FastAPI endpoints."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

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
