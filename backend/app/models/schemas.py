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
