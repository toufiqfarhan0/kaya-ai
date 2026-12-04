import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DeliveryDiffTable } from "@/components/DeliveryDiffTable";
import { FieldCapture } from "@/components/FieldCapture";
import { FloorplanOverlay } from "@/components/FloorplanOverlay";
import { McpInspectorDrawer } from "@/components/McpInspectorDrawer";
import { ProjectRegistryDialog } from "@/components/ProjectRegistryDialog";
import { SiteWalkLedger } from "@/components/SiteWalkLedger";
import SiteLensLandingPage from "@/app/page";
import SiteLensWorkbenchPage from "@/app/workbench/page";
import SiteLensDocsPage from "@/app/docs/page";
import SiteLensPitchPage from "@/app/pitch/page";
import { importProjectBundle } from "@/lib/api";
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
  recommended_actions: [],
  privacy_audit: BASE_PRIVACY,
  telemetry: BASE_TELEMETRY,
  evidence_hash: `sha256:${"a".repeat(64)}`,
};

describe("SiteLens UI Components", () => {
  it("renders both Observed and Specified pins on FloorplanOverlay mismatch and opens full sheet dialog", () => {
    render(<FloorplanOverlay result={WRONG_FLOOR_RESPONSE} />);
    expect(screen.getByText(/Spatial Mismatch/i)).toBeInTheDocument();
    expect(screen.getByText(/Observed on Site/i)).toBeInTheDocument();
    expect(screen.getByText(/Specified on Drawing/i)).toBeInTheDocument();
    expect(screen.getByText(/FOUND HERE/i)).toBeInTheDocument();
    expect(screen.getByText(/SPECIFIED SPOT/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Inspect M-301 full drawing/i }));
    expect(screen.getByText(/Observed on Site — Sheet M-301/i)).toBeInTheDocument();
  });

  it("renders short shipment variance, receipt ratio, and Copy OS&D hold in DeliveryDiffTable", async () => {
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
    expect(screen.getByText("LUG-KIT-400A")).toBeInTheDocument();
    expect(screen.getByText("-2")).toBeInTheDocument();
    expect(screen.getByText("67%")).toBeInTheDocument();
    expect(screen.getByText("SHORT")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Copy OS&D hold/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/Copied OS&D note/i)).toBeInTheDocument();
    });
  });

  it("renders human disambiguation buttons, candidate-less fallback, and resolve receipts", () => {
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
      matched_entities: [{ title: "HVAC Ductwork", timestamp: "[00:09–00:16]", delta_days: 4 }],
    };

    const { rerender } = render(
      <SiteWalkLedger result={walkResp} resolvingKey={null} onResolveHandoff={onResolve} />
    );
    expect(screen.getByText(/Human Confirmation Required/i)).toBeInTheDocument();
    const confirmBtns = screen.getAllByRole("button");
    expect(confirmBtns).toHaveLength(2);
    fireEvent.click(confirmBtns[0]!);
    expect(onResolve).toHaveBeenCalledWith("ho_test_lp2", "PO-4422:1", "CONFIRM_ACTION");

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

  it("switches tabs, shows file preview on upload, and triggers locate action in FieldCapture", () => {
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
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const sampleFile = new File(["png"], "field_panel.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [sampleFile] } });
    expect(onUploadEquip).toHaveBeenCalledWith(sampleFile, "");
    expect(screen.getByText("field_panel.png")).toBeInTheDocument();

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
    fireEvent.click(screen.getByRole("button", { name: /Find staging rack/i }));
    expect(onLocate).toHaveBeenCalledWith("SWB-M1");
  });

  it("renders ProjectRegistryDialog tabs and validates JSON import inline", () => {
    const onResolveHandoff = vi.fn();
    const overview: ProjectOverview = {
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
    render(
      <ProjectRegistryDialog
        open={true}
        initialTab="po_lines"
        onClose={vi.fn()}
        overview={overview}
        resolvingKey={null}
        onResolveHandoff={onResolveHandoff}
        onProjectImported={vi.fn()}
      />
    );
    expect(screen.getByText("CH-4B")).toBeInTheDocument();
    expect(screen.getByText("400-Ton Magnetic Bearing Chiller")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Handoffs/i }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm: LP-2A Lighting Panel/i }));
    expect(onResolveHandoff).toHaveBeenCalledWith("ho_reg_1", "PO-4422:1", "CONFIRM_ACTION");

    fireEvent.click(screen.getByRole("tab", { name: /Audit/i }));
    expect(screen.getByText(/140ms/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Import project/i }));
    const textarea = screen.getByLabelText(/Project bundle JSON/i);
    fireEvent.change(textarea, { target: { value: "{bad-json" } });
    fireEvent.click(screen.getByRole("button", { name: /Import & switch project/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Invalid JSON syntax/i);
    fireEvent.change(textarea, { target: { value: "{}" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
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

  it("renders hero statement, walkthrough MP4/GIF switcher, and FAQ accordion on landing page", () => {
    render(<SiteLensLandingPage />);
    expect(screen.getByText(/Verify sites\./i)).toBeInTheDocument();
    expect(screen.getByText(/Match specs\./i)).toBeInTheDocument();
    expect(screen.getByText(/Stop rework\./i)).toBeInTheDocument();
    expect(screen.queryByText(/8 PO lines/i)).not.toBeInTheDocument();
    const videoEl = document.querySelector("video");
    expect(videoEl).toBeTruthy();
    expect(videoEl?.getAttribute("src")).toBe("/videos/sitelens-workbench-demo.mp4");

    fireEvent.click(screen.getByRole("button", { name: "GIF" }));
    expect(
      screen.getByAltText(/Animated GIF walkthrough of the live SiteLens workbench/i)
    ).toHaveAttribute("src", "/videos/sitelens-workbench-demo.gif");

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

  it("renders Docs page with workflows, 2 site plates, and all 6 Amber MCP tools", () => {
    render(<SiteLensDocsPage />);
    expect(
      screen.getByRole("heading", { level: 1, name: /How teams and Amber use SiteLens\./i })
    ).toBeInTheDocument();
    expect(screen.queryByText(/8 PO lines/i)).not.toBeInTheDocument();
    expect(screen.getAllByText("verify_site_equipment").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("reconcile_gate_delivery").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("process_site_walk_audio").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("locate_material").length).toBeGreaterThanOrEqual(2);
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
});
