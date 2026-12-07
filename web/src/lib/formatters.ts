import type { SiteLensResponse } from "./types";

export interface CrewGuidance {
  who: string;
  when: string;
  action: string;
}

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
  ACTIONS_EXTRACTED: "Actions Logged — Site-Walk Records Extracted",
  LOCATED: "Located — Material Staging & Install Zone",
  HANDOFF_RESOLVED: "Resolved — Human Review Recorded",
  NO_SYSTEM_ENTITIES_FOUND: "No Match — Zero Project Entities Found",
  UNMATCHED_FLAG: "Stopped — Unmatched Equipment Identifier",
};

const ACTION_HEADLINES: Record<string, string> = {
  HOLD_INSTALL: "Hold Installation Immediately",
  HOLD_GATE_BOL_SIGNOFF: "Hold Gate BOL Sign-Off",
  HOLD_BOL_AND_FILE_OSD: "Hold BOL Sign-Off & File OS&D Claim",
  VERIFY_OVER_SHIPMENT_WITH_PM: "Verify Over-Shipment With Project Manager",
  RETAKE_GLARE_FREE_PHOTO: "Retake Clear, Glare-Free Nameplate Photo",
  FLAG_UNINDEXED_EQUIPMENT: "Flag Unindexed Equipment for PM Review",
  CONFIRM_LOCATION_BEFORE_BOLTING: "Confirm Room Placard Before Bolting",
  TRACK_DELIVERY_TO_ZONE: "Track Expected Delivery to Install Zone",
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
  HUMAN_DISAMBIGUATION_REQUIRED: "Confirm Which Equipment Applies",
  LOG_SITE_READINESS: "Log Early Site Readiness",
  LOG_UNMATCHED_TAG: "Flag Unmatched Tag for Review",
  CONFIRM_HANDOFF_DECISION: "Handoff Decision Recorded",
  REJECT_HANDOFF_FLAG: "Flagged & Closed Without Match",
  FLAG_FOR_PM_REVIEW: "Flagged for PM / Procurement Review",
  SELECT_PO_CANDIDATE: "Select Open Purchase Order Line",
};

const ACTION_GUIDANCE: Record<string, CrewGuidance> = {
  HOLD_INSTALL: {
    who: "Rigging Lead & Install Crew",
    when: "Right now — before bolting or anchoring",
    action: "Stop installation immediately and keep rigging hooks clear until relocated.",
  },
  NOTIFY_RIGGING_LEAD: {
    who: "Rigging Lead",
    when: "Before setting equipment on pad",
    action: "Move the unit to the drawing-specified floor and grid before bolting.",
  },
  QUARANTINE_SPEC_NONCONFORMANCE: {
    who: "Electrical / Mechanical QC Lead",
    when: "Before energization or hookup",
    action: "Tag out the unit and confirm voltage/model specs with the Project Manager.",
  },
  HOLD_GATE_BOL_SIGNOFF: {
    who: "Gate Receiving Clerk",
    when: "Before driver leaves Gate",
    action: "Do not sign clean BOL; mark exact short counts on the carrier receipt.",
  },
  HOLD_BOL_AND_FILE_OSD: {
    who: "Gate Receiving Clerk & Project Manager",
    when: "Before signing Bill of Lading",
    action: "Hold BOL sign-off, check unexpected items with vendor, and file an OS&D claim.",
  },
  SUBMIT_OSD_CLAIM_TO_VENDOR: {
    who: "Gate Receiving Clerk & Procurement",
    when: "Same shift as delivery",
    action: "Send the Over/Short/Damaged notice to the vendor for missing items.",
  },
  VERIFY_OVER_SHIPMENT_WITH_PM: {
    who: "Gate Receiving Clerk & Project Manager",
    when: "Before accepting extra units",
    action: "Confirm with the Project Manager whether extra units are on a revised PO.",
  },
  RETAKE_GLARE_FREE_PHOTO: {
    who: "Field Crew",
    when: "Before bolting or leaving unit",
    action: "Retake a clear, glare-free photo of the nameplate and room placard, or flag for PM.",
  },
  FLAG_UNINDEXED_EQUIPMENT: {
    who: "Project Engineer & Field Crew",
    when: "Before installing equipment",
    action: "Confirm with the PM whether this unlisted tag belongs to a new change order.",
  },
  CONFIRM_LOCATION_BEFORE_BOLTING: {
    who: "Field Supervisor",
    when: "Right now — before bolting",
    action: "Take a photo showing the room placard or confirm the room below before bolting.",
  },
  TRACK_DELIVERY_TO_ZONE: {
    who: "Material Coordinator",
    when: "Before scheduled install window",
    action: "Monitor PO arrival at the gate and route directly to the target install zone.",
  },
  CLEAR_FOR_INSTALLATION: {
    who: "Installation Crew",
    when: "Cleared to proceed now",
    action: "Nameplate, serial, and room match the drawing. Proceed with bolting.",
  },
  APPROVE_GATE_RECEIPT: {
    who: "Gate Receiving Clerk",
    when: "Cleared to unload now",
    action: "All lines match open PO counts. Sign BOL and move material to staging.",
  },
  CLEAR_GATE_RECEIPT: {
    who: "Gate Receiving Clerk",
    when: "Cleared to unload now",
    action: "Release Bill of Lading and log received inventory.",
  },
  DISPATCH_TO_INSTALL_ZONE: {
    who: "Warehouse & Material Crew",
    when: "Ready for staging transfer",
    action: "Pick material from the listed rack/bay and deliver to the target install zone.",
  },
  PROPOSE_SCHEDULE_UPDATE: {
    who: "Superintendent & Project Controls",
    when: "Next daily schedule review",
    action: "Review the reported delay against remaining activity float and update schedule.",
  },
  HUMAN_DISAMBIGUATION_REQUIRED: {
    who: "Site Superintendent or Project Manager",
    when: "Before saving update or proceeding",
    action: "Pick the exact equipment or panelboard below, or flag for PM review.",
  },
  LOG_SITE_READINESS: {
    who: "Superintendent & Trade Foreman",
    when: "Today's coordination huddle",
    action: "Log early room readiness so follow-on crews can mobilize ahead of schedule.",
  },
  FLAG_FOR_PM_REVIEW: {
    who: "Project Manager & Procurement",
    when: "Before ordering or releasing crew",
    action: "None of the listed matches fit—verify the physical unit/memo manually before proceeding.",
  },
  SELECT_PO_CANDIDATE: {
    who: "Warehouse & Material Crew",
    when: "Before staging dispatch",
    action: "Confirm which pending purchase order line you are looking for.",
  },
};

const SOURCE_LABELS: Record<string, string> = {
  purchase_order: "Purchase Order",
  drawing: "CAD Drawing",
  submittal: "Submittal",
  warehouse: "Warehouse Ledger",
  schedule: "Project Schedule",
  audio_segment: "Site-Walk Memo",
  image_ocr: "Captured Photo",
  project_registry: "Project Index",
  human_review: "Human Review",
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

export function formatActionGuidance(action: string): CrewGuidance {
  return (
    ACTION_GUIDANCE[action] ?? {
      who: "Site Supervisor & Field Crew",
      when: "Before next step",
      action: formatActionHeadline(action),
    }
  );
}

export function formatCrewGuidance(result: SiteLensResponse): CrewGuidance {
  const firstAction = result.recommended_actions[0];
  if (firstAction) {
    const mapped = ACTION_GUIDANCE[firstAction.action];
    if (mapped) {
      return {
        who: mapped.who,
        when: mapped.when,
        action: firstAction.detail?.trim() || mapped.action,
      };
    }
  }

  switch (result.verdict) {
    case "WRONG_LOCATION_CRITICAL":
      return {
        who: "Rigging Lead & Site Superintendent",
        when: "Right now — before bolting or anchoring",
        action: result.summary,
      };
    case "SPEC_MISMATCH":
      return {
        who: "QC Lead & Project Manager",
        when: "Before energization or hookup",
        action: result.summary,
      };
    case "SHORT_SHIPMENT_HOLD":
    case "OVER_SHIPMENT":
    case "WRONG_ITEM_HOLD":
      return {
        who: "Gate Receiving Clerk & Project Manager",
        when: "Before driver leaves or BOL is signed",
        action: result.summary,
      };
    case "VERIFIED_MATCH":
      return {
        who: "Installation Crew",
        when: "Cleared to proceed now",
        action: "Equipment and room match the drawing and purchase order. Safe to bolt.",
      };
    case "DELIVERY_COMPLETE":
      return {
        who: "Gate Receiving Clerk",
        when: "Cleared to unload now",
        action: "All delivery quantities match open PO lines. Sign BOL and move to staging.",
      };
    case "AMBIGUOUS_HANDOFF":
    case "CONTAINS_AMBIGUITIES_REVIEW":
      return {
        who: "Field Supervisor or Project Manager",
        when: "Before work continues",
        action: "Select the matching item below, or choose None of these / Flag for PM.",
      };
    case "ACTIONS_EXTRACTED":
      return {
        who: "Superintendent & Project Controls",
        when: "Next daily coordination sync",
        action: "Review the extracted site-walk delays and readiness items below.",
      };
    case "LOCATED":
      return {
        who: "Material Handling & Yard Crew",
        when: "Ready for staging transfer",
        action: result.summary,
      };
    case "HANDOFF_RESOLVED":
      return {
        who: "Field Crew & Project Manager",
        when: "Confirmed & logged",
        action: "Human confirmation saved. Follow the confirmed instructions below.",
      };
    default:
      return {
        who: "Project Engineer & Field Crew",
        when: "Before installing or accepting item",
        action:
          "Item was not found in the project index. Confirm with PM or retake a clear photo.",
      };
  }
}

export function buildCrewBriefText(result: SiteLensResponse): string {
  const guidance = formatCrewGuidance(result);
  const steps = result.recommended_actions
    .map((a, idx) => {
      const headline = formatActionHeadline(a.action);
      const detail = a.detail ? ` — ${a.detail}` : "";
      return `${idx + 1}. ${headline}${detail}`;
    })
    .join("\n");

  const lines = [
    `SiteLens Field Brief — ${formatVerdictHeadline(result.verdict)}`,
    `Project: ${result.project_id}`,
    `Summary: ${result.summary}`,
    `Who: ${guidance.who}`,
    `When: ${guidance.when}`,
    `What to do next: ${guidance.action}`,
  ];

  if (steps) {
    lines.push(`Action steps:\n${steps}`);
  }

  lines.push("Privacy: Worker faces & names hidden");
  lines.push(`Audit reference: ${result.request_id}`);

  return lines.join("\n");
}

export function buildHoldReportMarkdown(result: SiteLensResponse): string {
  const guidance = formatCrewGuidance(result);
  const reportType =
    result.tool === "reconcile_gate_delivery"
      ? "OS&D Gate Hold Claim"
      : "Field Non-Conformance & Hold Report (NCR)";
  const confPct = Math.round(result.confidence * 100);
  const discLines =
    result.discrepancies.length > 0
      ? result.discrepancies.map(
          (d) =>
            `- **${d.code}** (${d.severity}): Observed \`${d.observed}\` vs. Expected \`${d.expected}\` — *${d.estimated_rework_risk}*`
        )
      : ["- None recorded"];
  const citeLines =
    result.citations.length > 0
      ? result.citations.map((c) => `- **${formatSourceLabel(c.source_type)}** (\`${c.doc_id}\`): ${c.ref}`)
      : ["- None"];
  const actionLines =
    result.recommended_actions.length > 0
      ? result.recommended_actions.map(
          (a, i) =>
            `${i + 1}. **${formatActionHeadline(a.action)}** (${a.target})${a.detail ? ` — ${a.detail}` : ""}`
        )
      : [`1. ${guidance.action}`];

  return [
    `# SiteLens ${reportType}`,
    "",
    `- **Project:** \`${result.project_id}\``,
    `- **Verdict:** ${formatVerdictHeadline(result.verdict)} (\`${result.verdict}\`)`,
    `- **Confidence:** ${confPct}% (78% automated hold threshold)`,
    `- **Request ID:** \`${result.request_id}\``,
    `- **SHA-256 Receipt:** \`${result.evidence_hash}\``,
    "",
    "## Summary",
    result.summary,
    "",
    "## Crew Action Required",
    `- **Who:** ${guidance.who}`,
    `- **When:** ${guidance.when}`,
    `- **Next step:** ${guidance.action}`,
    "",
    "### Action Checklist",
    ...actionLines,
    "",
    "## Discrepancies & Risk",
    ...discLines,
    "",
    "## Cited Sources & Evidence",
    ...citeLines,
    "",
    "## Privacy & Telemetry Audit",
    `- Faces blurred locally: ${result.privacy_audit.faces_blurred}`,
    `- PII scrubbed: ${result.privacy_audit.pii_redacted ? "Yes" : "No"} (actor \`${result.privacy_audit.synthetic_actor_id}\`)`,
    `- Person tracking disabled: ${result.privacy_audit.person_tracking_disabled ? "Yes" : "No"}`,
    `- Models: ${result.telemetry.models_used.join(", ")} (${result.telemetry.latency_ms} ms, \$${result.telemetry.estimated_cost_usd.toFixed(4)})`,
    "",
  ].join("\n");
}
