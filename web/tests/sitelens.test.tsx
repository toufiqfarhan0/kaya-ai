import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { DeliveryDiffTable } from "@/components/DeliveryDiffTable";
import { FieldCapture } from "@/components/FieldCapture";
import { FloorplanOverlay } from "@/components/FloorplanOverlay";
import { McpInspectorDrawer } from "@/components/McpInspectorDrawer";
import { ProjectRegistryDialog } from "@/components/ProjectRegistryDialog";
import { SiteIsoMap } from "@/components/SiteIsoMap";
import { SiteLensWorkbench } from "@/components/SiteLensWorkbench";
import { SiteSpatialStage } from "@/components/SiteSpatialStage";
import { SiteWalkLedger } from "@/components/SiteWalkLedger";
import { boundsOf, boxFaces, depthOf, diamond, project, rotate, rotateExtent } from "@/lib/iso/projection";
import { buildSiteIsoScene } from "@/lib/iso/siteScene";
import { ZoneContextCard } from "@/components/ZoneContextCard";
import SiteLensLandingPage from "@/app/page";
import SiteLensWorkbenchPage from "@/app/workbench/page";
import SiteLensDocsPage from "@/app/docs/page";
import SiteLensPitchPage from "@/app/pitch/page";
import {
  fetchZoneContext,
  importProjectBundle,
  processTranscriptMemo,
  splitTranscriptMemoSegments,
} from "@/lib/api";
import {
  buildCrewBriefText,
  buildHoldReportMarkdown,
  formatActionHeadline,
  formatCrewGuidance,
  formatVerdictHeadline,
} from "@/lib/formatters";
import type { ProjectImportPayload, ProjectOverview, SiteLensResponse } from "@/lib/types";

const BASE_PRIVACY = {
  faces_blurred: 0,
  plates_blurred: 0,
  pii_redacted: true,
  person_tracking_disabled: true,
};

const BASE_TELEMETRY = {
  models_used: ["rapidocr-en-v4", "deterministic-entity-linker-v1"],
  input_tokens: 0,
  output_tokens: 0,
  estimated_cost_usd: 0,
  latency_ms: 185,
  mode: "local" as const,
};

const WRONG_FLOOR_RESPONSE: SiteLensResponse = {
  request_id: "sl_test_1",
  tool: "verify_site_equipment",
  project_id: "PROJ-HORIZON-DC1",
  status: "ACTION_REQUIRED",
  verdict: "WRONG_LOCATION_CRITICAL",
  confidence: 0.95,
  needs_human_review: false,
  candidates: [],
  summary: "CH-4B is in L3-PLANT-302 instead of L4-PENTHOUSE-N.",
  matched_entities: [
    {
      asset_tag: "CH-4B",
      po_id: "PO-4419",
      observed_zone: "L3-PLANT-302",
      expected_zone: "L4-PENTHOUSE-N",
      observed_coords: { sheet: "M-301", grid: "B3", svg_file: "floorplans/M-301.svg", x: 260, y: 240 },
      expected_coords: { sheet: "M-401", grid: "C4", svg_file: "floorplans/M-401.svg", x: 540, y: 175 },
    },
  ],
  discrepancies: [],
  citations: [{ source_type: "purchase_order", doc_id: "PO-4419", ref: "Line 3" }],
  recommended_actions: [
    {
      action: "HOLD_INSTALL",
      target: "L3-PLANT-302",
      requires_approval: false,
      detail: "Do NOT bolt CH-4B in L3-PLANT-302.",
    },
  ],
  privacy_audit: BASE_PRIVACY,
  telemetry: BASE_TELEMETRY,
  evidence_hash: `sha256:${"a".repeat(64)}`,
};

const SAMPLE_OVERVIEW: ProjectOverview = {
  project_id: "PROJ-HORIZON-DC1",
  zones: [
    {
      zone_id: "L3-PLANT-302",
      name: "Chiller Room 302",
      level: "Level 3",
      sheet: "M-301",
      rev: "Rev 1",
      grid: "B3",
      svg_file: "M-301.svg",
      pin_x: 260,
      pin_y: 240,
    },
  ],
  po_lines: [
    {
      po_id: "PO-4419",
      line_number: 3,
      asset_tag: "CH-4B",
      description: "400-Ton Magnetic Bearing Chiller",
      expected_zone_id: "L4-PENTHOUSE-N",
      ordered_qty: 1,
      previously_received_qty: 0,
    },
  ],
  schedule: [],
  warehouse: [],
  open_handoffs: [
    {
      handoff_id: "ho_reg_1",
      tool: "process_site_walk_audio",
      reason: "Confirm panelboard",
      candidates: [{ entity_id: "PO-4422:1", label: "LP-2A Lighting Panel" }],
    },
  ],
  audit_ledger: [
    {
      request_id: "sl_aud_1",
      verdict: "WRONG_LOCATION_CRITICAL",
      tool: "verify_site_equipment",
      confidence: 0.96,
      evidence_hash: `sha256:${"b".repeat(64)}`,
      response: { telemetry: { latency_ms: 140, estimated_cost_usd: 0 } },
    },
  ],
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SiteLens UI Components", () => {
  it("renders both Observed and Specified pins on FloorplanOverlay, visible Zoom label, and resets imgFailed on request_id change", () => {
    const { rerender } = render(<FloorplanOverlay result={WRONG_FLOOR_RESPONSE} />);
    expect(screen.getByText(/Spatial Mismatch/i)).toBeInTheDocument();
    expect(screen.getByText(/Observed on Site/i)).toBeInTheDocument();
    expect(screen.getByText(/Specified on Drawing/i)).toBeInTheDocument();
    expect(screen.getByText(/FOUND HERE/i)).toBeInTheDocument();
    expect(screen.getByText(/SPECIFIED SPOT/i)).toBeInTheDocument();
    expect(screen.getAllByText("Zoom").length).toBeGreaterThanOrEqual(2);

    const obsImg = screen.getByAltText(/Architectural sheet M-301/i);
    fireEvent.error(obsImg);
    expect(screen.getByText(/Sheet M-301 unavailable/i)).toBeInTheDocument();

    rerender(
      <FloorplanOverlay
        result={{
          ...WRONG_FLOOR_RESPONSE,
          request_id: "sl_test_2",
        }}
      />
    );
    expect(screen.queryByText(/Sheet M-301 unavailable/i)).not.toBeInTheDocument();
    expect(screen.getByAltText(/Architectural sheet M-301/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Inspect M-301 full drawing/i }));
    expect(screen.getByText(/Observed on Site — Sheet M-301/i)).toBeInTheDocument();
  });

  it("renders desktop table and mobile stacked diff cards with OS&D copy in DeliveryDiffTable", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    const slipResp: SiteLensResponse = {
      ...WRONG_FLOOR_RESPONSE,
      tool: "reconcile_gate_delivery",
      verdict: "SHORT_SHIPMENT_HOLD",
      matched_entities: [
        {
          po_id: "PO-4422",
          po_line: 3,
          asset_tag: "LUG-KIT-400A",
          sku: "SQD-NLK-400",
          remaining_open_qty: 6,
          delivered_qty: 4,
          variance: -2,
          line_status: "SHORT",
        },
      ],
    };
    render(<DeliveryDiffTable result={slipResp} />);
    const table = screen.getByRole("table");
    expect(within(table).getByText("LUG-KIT-400A")).toBeInTheDocument();
    expect(within(table).getByText("-2")).toBeInTheDocument();
    expect(within(table).getByText("67%")).toBeInTheDocument();
    expect(within(table).getByText("SHORT")).toBeInTheDocument();

    const mobileList = screen.getByRole("list", { name: /Packing slip line variances/i });
    expect(within(mobileList).getByText(/L3 · LUG-KIT-400A/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Copy OS&D hold/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/Copied OS&D note/i)).toBeInTheDocument();
    });
  });

  it("renders human disambiguation buttons, None of these / Flag for PM option, and candidate-less fallback", () => {
    const onResolve = vi.fn();
    const walkResp: SiteLensResponse = {
      ...WRONG_FLOOR_RESPONSE,
      tool: "process_site_walk_audio",
      status: "NEEDS_HUMAN_REVIEW",
      verdict: "CONTAINS_AMBIGUITIES_REVIEW",
      needs_human_review: true,
      handoff_id: "ho_test_lp2",
      handoff_reason: "Ambiguous panelboard on Level 2",
      candidates: [
        {
          entity_id: "PO-4422:1",
          entity_type: "po_line",
          label: "LP-2A Lighting Panel",
          score: 0.5,
          zone_id: "L2-ELEC-201",
          po_id: "PO-4422",
        },
        {
          entity_id: "PO-4422:2",
          entity_type: "po_line",
          label: "LP-2B Aux Panel",
          score: 0.5,
          zone_id: "L2-ELEC-201",
          po_id: "PO-4422",
        },
      ],
      matched_entities: [
        {
          title: "HVAC Ductwork",
          timestamp: "[00:09–00:16]",
          delta_days: 4,
          note: "[Note 1] Level 2 HVAC ductwork on ACT-204 will slip 4 days.",
        },
      ],
    };

    const { rerender } = render(
      <SiteWalkLedger result={walkResp} resolvingKey={null} onResolveHandoff={onResolve} />
    );
    expect(screen.getByText(/Human Confirmation Required/i)).toBeInTheDocument();
    expect(screen.getByText(/\[Note 1\] Level 2 HVAC ductwork/i)).toBeInTheDocument();
    const btns = screen.getAllByRole("button");
    expect(btns).toHaveLength(3);
    fireEvent.click(btns[0]!);
    expect(onResolve).toHaveBeenCalledWith("ho_test_lp2", "PO-4422:1", "CONFIRM_ACTION");

    fireEvent.click(screen.getByRole("button", { name: /None of these \/ Flag for PM/i }));
    expect(onResolve).toHaveBeenCalledWith("ho_test_lp2", "ho_test_lp2", "REJECT_FLAG");

    rerender(
      <SiteWalkLedger
        result={{
          ...walkResp,
          candidates: [],
          handoff_id: "ho_glare",
          handoff_reason: "Unreadable nameplate",
        }}
        resolvingKey={null}
        onResolveHandoff={onResolve}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /Acknowledge & close review/i }));
    expect(onResolve).toHaveBeenCalledWith("ho_glare", "ho_glare", "REJECT_FLAG");
  });

  it("toggles McpInspectorDrawer JSON output", () => {
    render(<McpInspectorDrawer result={WRONG_FLOOR_RESPONSE} />);
    const toggle = screen.getByRole("button", { name: /Amber MCP Contract Output/i });
    expect(screen.queryByText(/"evidence_hash"/)).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.getByText(/"evidence_hash"/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Open MCP JSON dialog/i }));
    expect(screen.getByText(/Amber MCP Envelope/i)).toBeInTheDocument();
  });

  it("scopes file preview to active tab, separates camera vs gallery, supports quick-note presets, mic fallback, and Locate chips", () => {
    const onLocate = vi.fn();
    const onTranscript = vi.fn();
    const onTabChange = vi.fn();
    const onUploadEquip = vi.fn();
    const { rerender } = render(
      <FieldCapture
        activeProjectId="PROJ-HORIZON-DC1"
        activeTab="equipment"
        activeScenarioId="ch4b_wrong_floor"
        onTabChange={onTabChange}
        busy={false}
        onRunDemo={vi.fn()}
        onUploadEquipment={onUploadEquip}
        onUploadSlip={vi.fn()}
        onUploadAudio={vi.fn()}
        onSubmitTranscript={onTranscript}
        onLocateMaterial={onLocate}
      />
    );

    expect(screen.getByText(/Try wrong-floor chiller sample/i)).toBeInTheDocument();
    expect(screen.getByText(/Take camera photo/i)).toBeInTheDocument();
    expect(screen.getByText(/Choose photo from device/i)).toBeInTheDocument();

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const sampleFile = new File(["png"], "field_panel.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [sampleFile] } });
    expect(onUploadEquip).toHaveBeenCalledWith(sampleFile, "");
    expect(screen.getByText("field_panel.png")).toBeInTheDocument();

    // CLICK-PATH-003: switching to Locate hides equipment preview
    fireEvent.click(screen.getByRole("tab", { name: /Locate/i }));
    expect(onTabChange).toHaveBeenCalledWith("warehouse");

    rerender(
      <FieldCapture
        activeProjectId="PROJ-HORIZON-DC1"
        activeTab="warehouse"
        activeScenarioId={null}
        onTabChange={onTabChange}
        busy={false}
        onRunDemo={vi.fn()}
        onUploadEquipment={onUploadEquip}
        onUploadSlip={vi.fn()}
        onUploadAudio={vi.fn()}
        onSubmitTranscript={onTranscript}
        onLocateMaterial={onLocate}
      />
    );
    expect(screen.queryByText("field_panel.png")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "CH-4B (Chiller)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "YARD-PAD-01 (Yard Zone)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Find staging rack/i }));
    expect(onLocate).toHaveBeenCalledWith("SWB-M1");

    // Site walk quick-note presets & mic fallback
    rerender(
      <FieldCapture
        activeProjectId="PROJ-HORIZON-DC1"
        activeTab="sitewalk"
        activeScenarioId={null}
        onTabChange={onTabChange}
        busy={false}
        onRunDemo={vi.fn()}
        onUploadEquipment={onUploadEquip}
        onUploadSlip={vi.fn()}
        onUploadAudio={vi.fn()}
        onSubmitTranscript={onTranscript}
        onLocateMaterial={onLocate}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /Level 3 chillers ready early/i }));
    expect(screen.getByLabelText(/Or type \/ dictate walkdown note/i)).toHaveValue(
      "Level 3 plant room ACT-301 for CH-3A is ready 2 days early for rigging."
    );
    fireEvent.click(screen.getByRole("button", { name: /Voice note \(Mic\)/i }));
    expect(screen.getByText(/Voice dictation is unavailable in this browser/i)).toBeInTheDocument();

    // Switching to custom non-Horizon project clears walkText
    rerender(
      <FieldCapture
        activeProjectId="PROJ-BAYVIEW-02"
        activeTab="sitewalk"
        activeScenarioId={null}
        onTabChange={onTabChange}
        busy={false}
        onRunDemo={vi.fn()}
        onUploadEquipment={onUploadEquip}
        onUploadSlip={vi.fn()}
        onUploadAudio={vi.fn()}
        onSubmitTranscript={onTranscript}
        onLocateMaterial={onLocate}
      />
    );
    expect(screen.getByLabelText(/Or type \/ dictate walkdown note/i)).toHaveValue("");
  });

  it("renders ProjectRegistryDialog with Reject flag, Guided Quick-add jobsite form, sample template, and JSON validation", async () => {
    const onResolveHandoff = vi.fn();
    const onProjectImported = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          project_id: "PROJ-CUSTOM-99",
          name: "Custom Site",
          location: "Austin, TX",
          zone_count: 1,
          po_line_count: 1,
          open_handoff_count: 0,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    render(
      <ProjectRegistryDialog
        open={true}
        initialTab="po_lines"
        onClose={vi.fn()}
        overview={SAMPLE_OVERVIEW}
        resolvingKey={null}
        onResolveHandoff={onResolveHandoff}
        onProjectImported={onProjectImported}
      />
    );
    expect(screen.getByText("CH-4B")).toBeInTheDocument();
    expect(screen.getByText("400-Ton Magnetic Bearing Chiller")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Handoffs/i }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm: LP-2A Lighting Panel/i }));
    expect(onResolveHandoff).toHaveBeenCalledWith("ho_reg_1", "PO-4422:1", "CONFIRM_ACTION");

    fireEvent.click(screen.getByRole("button", { name: /None of these \/ Flag for PM/i }));
    expect(onResolveHandoff).toHaveBeenCalledWith("ho_reg_1", "ho_reg_1", "REJECT_FLAG");

    fireEvent.click(screen.getByRole("tab", { name: /Audit/i }));
    expect(screen.getByText(/140ms/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Import project/i }));
    // Guided Quick-add jobsite form is active by default
    expect(screen.getByLabelText("Project ID")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Load sample template/i })).toBeInTheDocument();
    expect(screen.getByText(/Upload \.json file/i)).toBeInTheDocument();

    // Verify invalid JSON validation when switching to Paste or upload JSON
    fireEvent.click(screen.getByRole("button", { name: /Paste or upload JSON/i }));
    const textarea = screen.getByLabelText(/Project bundle JSON/i);
    fireEvent.change(textarea, { target: { value: "{bad-json" } });
    fireEvent.click(screen.getByRole("button", { name: /Import & switch project/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Invalid JSON syntax/i);
    fireEvent.change(textarea, { target: { value: "{}" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // Switch back to Quick-add jobsite form and submit
    fireEvent.click(screen.getByRole("button", { name: /Quick-add jobsite form/i }));
    fireEvent.change(screen.getByLabelText("Project ID"), { target: { value: "PROJ-CUSTOM-99" } });
    fireEvent.click(screen.getByRole("button", { name: /Import & switch project/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(onProjectImported).toHaveBeenCalledWith(
        expect.objectContaining({ project_id: "PROJ-CUSTOM-99" })
      );
    });
  });

  it("formats all backend actions, crew guidance, crew brief text, multi-note memos, and zone context", async () => {
    expect(formatActionHeadline("HOLD_BOL_AND_FILE_OSD")).toMatch(/Hold BOL Sign-Off/i);
    expect(formatActionHeadline("VERIFY_OVER_SHIPMENT_WITH_PM")).toMatch(/Verify Over-Shipment/i);
    expect(formatActionHeadline("RETAKE_GLARE_FREE_PHOTO")).toMatch(/Glare-Free/i);
    expect(formatActionHeadline("FLAG_UNINDEXED_EQUIPMENT")).toMatch(/Unindexed Equipment/i);
    expect(formatActionHeadline("CONFIRM_LOCATION_BEFORE_BOLTING")).toMatch(/Before Bolting/i);
    expect(formatActionHeadline("TRACK_DELIVERY_TO_ZONE")).toMatch(/Delivery to Install Zone/i);
    expect(formatVerdictHeadline("ACTIONS_EXTRACTED")).toMatch(/Actions Logged/i);

    const guidance = formatCrewGuidance(WRONG_FLOOR_RESPONSE);
    expect(guidance.who).toMatch(/Rigging Lead/i);
    expect(guidance.when).toMatch(/before bolting/i);

    const brief = buildCrewBriefText(WRONG_FLOOR_RESPONSE);
    expect(brief).toContain("What to do next:");
    expect(brief).toContain("Worker faces & names hidden");
    expect(brief).not.toContain("{");

    const segments = splitTranscriptMemoSegments(
      "Level 2 HVAC ductwork on ACT-204 will slip 4 days. Schneider panel on Level 2 is missing its lug kit."
    );
    expect(segments).toHaveLength(2);
    expect(segments[0]).toMatchObject({ start_ms: 0, end_ms: 8000, speaker: "SUPT-01" });
    expect(segments[0]?.text).toMatch(/^\[Note 1\]/);
    expect(segments[1]).toMatchObject({ start_ms: 8000, end_ms: 16000, speaker: "SUPT-01" });
    expect(segments[1]?.text).toMatch(/^\[Note 2\]/);

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify(WRONG_FLOOR_RESPONSE), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    await processTranscriptMemo("First note.\nSecond note.", "PROJ-HORIZON-DC1");
    const sentBody = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body));
    const parsedSegments = JSON.parse(sentBody.audio_path_or_b64);
    expect(parsedSegments).toHaveLength(2);
    expect(parsedSegments[1].text).toBe("[Note 2] Second note.");

    // fetchZoneContext fallback on 404 derives context from overview
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("Not found", { status: 404 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(SAMPLE_OVERVIEW), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    const ctx = await fetchZoneContext("PROJ-HORIZON-DC1", "L3-PLANT-302");
    expect(ctx.zone_id).toBe("L3-PLANT-302");
    expect(ctx.sheet).toBe("M-301");
  });

  it("renders ZoneContextCard for nearby storage, planned items, and schedule activities", () => {
    const locateResp: SiteLensResponse = {
      ...WRONG_FLOOR_RESPONSE,
      tool: "locate_material",
      verdict: "LOCATED",
      matched_entities: [
        {
          asset_tag: "SWB-M1",
          storage_zone_id: "WH-RACK-B04",
          target_zone_id: "L2-ELEC-201",
          nearby_in_storage_zone: [
            {
              inventory_id: "INV-2",
              asset_tag: "LP-2A",
              po_id: "PO-4422",
              rack_or_bay: "B-05",
              status: "STAGED",
              target_zone_id: "L2-ELEC-201",
              scheduled_activity_id: "ACT-208",
            },
          ],
          same_target_zone_items: [
            {
              po_id: "PO-4422",
              line_number: 3,
              asset_tag: "LUG-KIT-400A",
              description: "400A Neutral Lug Kit",
              ordered_qty: 6,
              previously_received_qty: 0,
              po_status: "IN_TRANSIT",
            },
          ],
          zone_schedule_activities: [
            {
              activity_id: "ACT-208",
              title: "Level 2 Panelboards Termination",
              status: "SCHEDULED",
              float_days: 1,
              planned_finish: "2026-12-14",
            },
          ],
        },
      ],
    };

    render(<ZoneContextCard result={locateResp} />);
    expect(screen.getByText(/What else is here & planned next/i)).toBeInTheDocument();
    expect(screen.getByText("LP-2A")).toBeInTheDocument();
    expect(screen.getByText("LUG-KIT-400A")).toBeInTheDocument();
    expect(screen.getByText("ACT-208")).toBeInTheDocument();
  });

  it("renders crew-first verdict banner, collapsible audit details, and cancelable loading state in SiteLensWorkbench", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/overview")) {
        return Promise.resolve(
          new Response(JSON.stringify(SAMPLE_OVERVIEW), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.includes("/projects")) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.includes("/health")) {
        return Promise.resolve(
          new Response(JSON.stringify({ status: "ok", mode: "local", projects_indexed: 1 }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.includes("/zone-context")) {
        return Promise.resolve(new Response("Not found", { status: 404 }));
      }
      return Promise.resolve(
        new Response(JSON.stringify(WRONG_FLOOR_RESPONSE), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    });

    render(<SiteLensWorkbench />);
    expect(
      screen.getByText(/Sample Horizon jobsite checks/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Checking capture against specs & drawings… Hiding worker faces first/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cancel/i })).toBeInTheDocument();

    const verdictHeading = await screen.findByRole("heading", {
      level: 2,
      name: /Critical Hold — Equipment Found on Wrong Floor/i,
    });
    expect(verdictHeading).toBeInTheDocument();
    expect(screen.getByText("What to do next")).toBeInTheDocument();
    expect(screen.getByText(/Worker faces & names hidden/i)).toBeInTheDocument();
    expect(screen.queryByText("WRONG_LOCATION_CRITICAL")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Audit receipt & technical details/i }));
    expect(screen.getByText("WRONG_LOCATION_CRITICAL")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Copy crew instructions/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
  });

  it("formats FastAPI 422 validation errors cleanly in api parseOrThrow", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          detail: [{ loc: ["body", "po_lines"], msg: "Field required" }],
        }),
        { status: 422, headers: { "Content-Type": "application/json" } }
      )
    );
    await expect(
      importProjectBundle({
        project_id: "PROJ-BAD",
        name: "Bad",
        location: "Test",
        zones: [],
        po_lines: [],
      } as ProjectImportPayload)
    ).rejects.toThrow("body.po_lines: Field required");
    fetchSpy.mockRestore();
  });

  it("renders hero statement, ONLY animated GIF on #workbench, and FAQ accordion on landing page", () => {
    render(<SiteLensLandingPage />);
    expect(screen.getByText(/Check sites\./i)).toBeInTheDocument();
    expect(screen.getByText(/Catch errors\./i)).toBeInTheDocument();
    expect(screen.getByText(/Avoid rework\./i)).toBeInTheDocument();
    expect(screen.queryByText(/8 PO lines/i)).not.toBeInTheDocument();

    expect(document.querySelector("video")).toBeNull();
    expect(screen.queryByRole("button", { name: "MP4" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "GIF" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pause|Play/i })).not.toBeInTheDocument();

    expect(
      screen.getByAltText(
        /Full walkthrough of SiteLens landing page, live workbench checks, docs, and pitch deck/i
      )
    ).toHaveAttribute("src", "/videos/sitelens-workbench-demo.gif");

    expect(
      screen.getByRole("link", { name: /Open interactive benchmark/i })
    ).toHaveAttribute("href", "/workbench");

    expect(
      screen.getByRole("button", { name: /Can a resolved human handoff be accidentally submitted twice/i })
    ).toBeInTheDocument();
    const q2 = screen.getByRole("button", {
      name: /What works offline in local mode versus hybrid mode/i,
    });
    expect(q2).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(q2);
    expect(q2).toHaveAttribute("aria-expanded", "true");
  });

  it("renders dedicated /workbench page with interactive heading and docs link", () => {
    render(<SiteLensWorkbenchPage />);
    expect(
      screen.getByRole("heading", { level: 1, name: /Live field workbench/i })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Read user & MCP docs/i })).toHaveAttribute(
      "href",
      "/docs"
    );
  });

  it("renders Docs page with workflows, 2 site plates, and all 7 Amber MCP tools including get_zone_context", () => {
    render(<SiteLensDocsPage />);
    expect(
      screen.getByRole("heading", { level: 1, name: /How teams and Amber use SiteLens\./i })
    ).toBeInTheDocument();
    expect(screen.queryByText(/8 PO lines/i)).not.toBeInTheDocument();
    expect(screen.getAllByText("verify_site_equipment").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("reconcile_gate_delivery").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("process_site_walk_audio").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("locate_material").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("get_zone_context").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("resolve_human_handoff")).toBeInTheDocument();
    expect(screen.getByText("list_projects")).toBeInTheDocument();
  });

  it("steps through Pitch deck via Continue, dots, and keyboard ArrowRight/ArrowLeft", () => {
    render(<SiteLensPitchPage />);
    expect(screen.getByText("Slide 1 / 9")).toBeInTheDocument();
    expect(screen.queryByText(/8 PO lines/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));
    expect(screen.getByText("Slide 2 / 9")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByText("Slide 3 / 9")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByText("Slide 2 / 9")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Slide 8" }));
    expect(screen.getByText("Slide 8 / 9")).toBeInTheDocument();
    expect(screen.getByAltText(/Level 4 mechanical penthouse chiller bay/i)).toBeInTheDocument();
    expect(screen.getByAltText(/Gate B receiving bay electrical conduit racks/i)).toBeInTheDocument();
  });

  it("formats and triggers downloadable NCR Hold Markdown report on critical verdicts", async () => {
    const md = buildHoldReportMarkdown(WRONG_FLOOR_RESPONSE);
    expect(md).toContain("SiteLens Field Non-Conformance & Hold Report (NCR)");
    expect(md).toContain(WRONG_FLOOR_RESPONSE.evidence_hash);
    expect(md).toContain("WRONG_LOCATION_CRITICAL");

    const createUrlSpy = vi.fn(() => "blob:sitelens-ncr");
    const revokeSpy = vi.fn();
    Object.assign(URL, { createObjectURL: createUrlSpy, revokeObjectURL: revokeSpy });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/health")) {
          return new Response(
            JSON.stringify({ status: "ok", mode: "local", ocr_ready: true, projects_indexed: 4, open_handoffs: 0 }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/projects")) {
          return new Response(JSON.stringify([{ project_id: "PROJ-HORIZON-DC1", name: "Project Horizon", location: "SJ" }]), { status: 200 });
        }
        if (url.includes("/overview")) {
          return new Response(JSON.stringify({ zones: [], po_lines: [], submittals: [], schedule: [], warehouse: [], open_handoffs: [], audit_ledger: [] }), { status: 200 });
        }
        return new Response(JSON.stringify(WRONG_FLOOR_RESPONSE), { status: 200 });
      })
    );

    render(<SiteLensWorkbench />);
    fireEvent.click(screen.getByRole("button", { name: /Chiller CH-4B in Room 302/i }));
    const exportBtn = await screen.findByRole("button", { name: /Export NCR hold/i });
    fireEvent.click(exportBtn);
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    clickSpy.mockRestore();
  });

  it("projects 2:1 isometric coordinates and builds 3D spatial scenes across workflows", () => {
    const rot1 = rotate(10, 20, 1);
    expect(rot1).toEqual({ x: -20, y: 10 });
    expect(rotateExtent(20, 10, 0)).toEqual({ x: 20, y: 10 });
    expect(rotateExtent(20, 10, 1)).toEqual({ x: 10, y: 20 });
    const pt = project(100, 0, 50);
    expect(pt.x).toBeCloseTo(50, 5);
    expect(pt.y).toBeCloseTo(25 - 50, 5);
    expect(depthOf(10, 20)).toBe(30);
    expect(depthOf(10, 20, 5, 3)).toBe(38);
    const d = diamond(0, 0, 20, 10, 0);
    expect(d[0]).toEqual(project(-20, -10, 0));
    expect(d[1]).toEqual(project(20, -10, 0));
    expect(d[2]).toEqual(project(20, 10, 0));
    expect(d[3]).toEqual(project(-20, 10, 0));
    expect(
      boundsOf([
        { x: -5, y: 2 },
        { x: 12, y: -3 },
        { x: 3, y: 9 },
      ])
    ).toEqual({ minX: -5, maxX: 12, minY: -3, maxY: 9 });
    const faces = boxFaces(0, 0, 20, 20, 40, 0);
    expect(faces.roof).toHaveLength(4);
    expect(faces.left).toHaveLength(4);
    expect(faces.right).toHaveLength(4);

    const overview: ProjectOverview = {
      project_id: "PROJ-HORIZON-DC1",
      zones: [
        {
          zone_id: "L4-PENTHOUSE-N",
          name: "Penthouse Chiller Bay 1",
          level: "Level 4",
          sheet: "M-401",
          rev: "Rev 2",
          grid: "C4",
          svg_file: "M-401.svg",
          pin_x: 540,
          pin_y: 175,
        },
        {
          zone_id: "L3-PLANT-302",
          name: "Chiller Room 302",
          level: "Level 3",
          sheet: "M-301",
          rev: "Rev 1",
          grid: "B3",
          svg_file: "M-301.svg",
          pin_x: 260,
          pin_y: 240,
        },
      ],
      po_lines: [],
      schedule: [],
      warehouse: [],
      open_handoffs: [],
      audit_ledger: [],
    };

    const mismatchScene = buildSiteIsoScene("PROJ-HORIZON-DC1", overview, WRONG_FLOOR_RESPONSE);
    expect(mismatchScene.slabs).toHaveLength(2);
    expect(mismatchScene.blocks.some((b) => b.tone === "hold")).toBe(true);
    expect(mismatchScene.arcs).toHaveLength(1);
    expect(mismatchScene.arcs[0]?.label).toBe("L3-PLANT-302 -> L4-PENTHOUSE-N");

    // SPEC_MISMATCH, VERIFIED_MATCH, missing observed_zone arc guard, & gate delivery per-item variance check
    const specMismatch = buildSiteIsoScene("PROJ-HORIZON-DC1", overview, {
      ...WRONG_FLOOR_RESPONSE,
      verdict: "SPEC_MISMATCH",
    });
    expect(specMismatch.blocks.some((b) => b.tone === "hold")).toBe(true);

    const verifiedScene = buildSiteIsoScene("PROJ-HORIZON-DC1", overview, {
      ...WRONG_FLOOR_RESPONSE,
      verdict: "VERIFIED_MATCH",
      matched_entities: [{ observed_zone: "L4-PENTHOUSE-N", expected_zone: "L4-PENTHOUSE-N", asset_tag: "CH-4B" }],
    });
    expect(verifiedScene.blocks.some((b) => b.tone === "verified")).toBe(true);
    expect(verifiedScene.arcs).toHaveLength(0);

    const noObsScene = buildSiteIsoScene("PROJ-HORIZON-DC1", overview, {
      ...WRONG_FLOOR_RESPONSE,
      matched_entities: [{ expected_zone: "L4-PENTHOUSE-N", asset_tag: "CH-4B" }],
    });
    expect(noObsScene.arcs).toHaveLength(0);

    const overviewWithPo: ProjectOverview = {
      ...overview,
      po_lines: [
        { po_id: "PO-4422", line_number: 1, asset_tag: "LP-2A", expected_zone_id: "L3-PLANT-302", model: "NQ" },
        { po_id: "PO-4422", line_number: 3, asset_tag: "LUG-KIT-400A", expected_zone_id: "L4-PENTHOUSE-N", model: "Lug" },
      ],
    };
    const gateScene = buildSiteIsoScene("PROJ-HORIZON-DC1", overviewWithPo, {
      ...WRONG_FLOOR_RESPONSE,
      tool: "reconcile_gate_delivery",
      verdict: "SHORT_SHIPMENT_HOLD",
      matched_entities: [
        { asset_tag: "OTHER-ITEM", variance: 0, po_id: "PO-4422" },
        { asset_tag: "LUG-KIT-400A", variance: -2, po_id: "PO-4422" },
        { asset_tag: "LP-2A", variance: 0, po_id: "PO-4422" },
      ],
    });
    expect(gateScene.blocks.find((b) => b.id === "eq:LP-2A")?.tone).toBe("neutral");
    expect(gateScene.blocks.find((b) => b.id === "eq:LUG-KIT-400A")?.tone).toBe("hold");

    render(<SiteIsoMap projectId="PROJ-HORIZON-DC1" overview={overview} result={WRONG_FLOOR_RESPONSE} />);
    expect(screen.getByText(/Rotate 90/i)).toBeInTheDocument();
    expect(screen.getByText(/Angle 0°/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Rotate isometric building 90 degrees/i }));
    expect(screen.getByText(/Angle 90°/i)).toBeInTheDocument();
  });

  it("renders SiteSpatialStage mode tabs including 3D BIM (.ifc) fallback in JSDOM", async () => {
    const overview: ProjectOverview = {
      project_id: "PROJ-HORIZON-DC1",
      zones: [
        {
          zone_id: "L4-PENTHOUSE-N",
          name: "Penthouse Chiller Bay 1",
          level: "Level 4",
          sheet: "M-401",
          rev: "Rev 2",
          grid: "C4",
          svg_file: "M-401.svg",
          pin_x: 540,
          pin_y: 175,
        },
      ],
      po_lines: [],
      schedule: [],
      warehouse: [],
      open_handoffs: [],
      audit_ledger: [],
    };
    render(<SiteSpatialStage projectId="PROJ-HORIZON-DC1" overview={overview} result={WRONG_FLOOR_RESPONSE} />);
    expect(screen.getByRole("button", { name: "3D + 2D Split" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "3D Isometric" })).toBeInTheDocument();
    const bimBtn = screen.getByRole("button", { name: "3D BIM (.ifc)" });
    fireEvent.click(bimBtn);
    const msgs = await screen.findAllByText(/WebGL is disabled in this browser context/i);
    expect(msgs.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole("button", { name: "2D CAD" }));
    expect(screen.getByText("SPECIFIED SPOT")).toBeInTheDocument();
  });
});
