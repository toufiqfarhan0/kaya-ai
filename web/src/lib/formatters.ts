const VERDICT_HEADLINES: Record<string, string> = {
  WRONG_LOCATION_CRITICAL: "Critical Hold — Equipment Found on Wrong Floor",
  SHORT_SHIPMENT_HOLD: "Gate Hold — Short Shipment Variance",
  OVER_SHIPMENT: "Gate Hold — Over-Shipment Variance",
  SPEC_MISMATCH: "Hold — Technical Specification Mismatch",
  WRONG_ITEM_HOLD: "Gate Hold — Unlisted Material on Slip",
  VERIFIED_MATCH: "Verified — Matches Drawing & Purchase Order",
  DELIVERY_COMPLETE: "Gate Cleared — Full Delivery Reconciled",
  AMBIGUOUS_HANDOFF: "Action Required — Confirm Ambiguous Match",
  CONTAINS_AMBIGUITIES_REVIEW: "Action Required — Review Extracted Updates",
  LOCATED: "Located — Material Staging & Install Zone",
  HANDOFF_RESOLVED: "Resolved — Human Review Recorded",
  NO_SYSTEM_ENTITIES_FOUND: "No Match — Zero Project Entities Found",
  UNMATCHED_FLAG: "Stopped — Unmatched Equipment Identifier",
};

const ACTION_HEADLINES: Record<string, string> = {
  HOLD_INSTALL: "Hold Installation Immediately",
  HOLD_GATE_BOL_SIGNOFF: "Hold Gate BOL Sign-Off",
  NOTIFY_RIGGING_LEAD: "Notify Rigging Lead to Relocate",
  QUARANTINE_SPEC_NONCONFORMANCE: "Quarantine Spec Non-Conformance",
  ISSUE_OSD_HOLD: "Issue Carrier OS&D Gate Hold",
  SUBMIT_OSD_CLAIM_TO_VENDOR: "Submit Vendor OS&D Claim",
  FLAG_PM_VARIANCE: "Escalate Variance to Project Manager",
  CLEAR_FOR_INSTALLATION: "Clear Equipment for Bolting",
  CLEAR_GATE_RECEIPT: "Release Gate BOL & Receive Inventory",
  APPROVE_GATE_RECEIPT: "Approve Gate Receipt & Unload",
  ROUTE_TO_STAGING: "Route Material to Staging Zone",
  DISPATCH_TO_INSTALL_ZONE: "Dispatch to Target Install Zone",
  PROPOSE_SCHEDULE_UPDATE: "Propose Schedule Float Update",
  HUMAN_DISAMBIGUATION_REQUIRED: "Confirm Disambiguation Match",
  LOG_SITE_READINESS: "Log Early Site Readiness",
  LOG_UNMATCHED_TAG: "Flag Unmatched Tag for Review",
};

const SOURCE_LABELS: Record<string, string> = {
  purchase_order: "Purchase Order",
  drawing: "CAD Drawing",
  submittal: "Submittal",
  warehouse: "Warehouse Ledger",
  schedule: "Project Schedule",
  audio_segment: "Site-Walk Transcript",
};

function toTitlePhrase(code: string): string {
  return code
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function formatVerdictHeadline(verdict: string): string {
  return VERDICT_HEADLINES[verdict] ?? toTitlePhrase(verdict);
}

export function formatActionHeadline(action: string): string {
  return ACTION_HEADLINES[action] ?? toTitlePhrase(action);
}

export function formatSourceLabel(sourceType: string): string {
  return SOURCE_LABELS[sourceType] ?? toTitlePhrase(sourceType);
}
