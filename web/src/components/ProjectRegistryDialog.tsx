"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { FileText, FileUp, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { importProjectBundle, parseSubmittalPdf } from "@/lib/api";
import type {
  ProjectImportPayload,
  ProjectOverview,
  ProjectSummary,
  SubmittalParseResult,
} from "@/lib/types";

export type RegistryTab =
  | "po_lines"
  | "zones"
  | "warehouse"
  | "handoffs"
  | "audit"
  | "import";

type ImportMode = "json" | "form";

const CUSTOM_PROJECT_SAMPLE: ProjectImportPayload = {
  project_id: "PROJ-BAYVIEW-02",
  name: "Bayview Substation Expansion",
  location: "Oakland, CA",
  zones: [
    {
      zone_id: "BAYVIEW-SWGR-01",
      name: "Switchgear Bay 1",
      level: "Level 1",
      sheet: "E-101",
      rev: "Rev 2",
      grid: "B-2",
      svg_file: "M-401.svg",
      pin_x: 420,
      pin_y: 240,
    },
    {
      zone_id: "BAYVIEW-YARD-02",
      name: "North Transformer Pad",
      level: "Site Yard",
      sheet: "E-102",
      rev: "Rev 1",
      grid: "D-4",
      svg_file: "M-401.svg",
      pin_x: 210,
      pin_y: 360,
    },
  ],
  po_lines: [
    {
      po_id: "PO-9010",
      vendor: "Pacific Switchgear",
      csi_division: "26",
      line_number: 1,
      sku: "SWG-15KV-01",
      asset_tag: "SWG-101",
      model: "PS-15kV-MetalClad",
      serial: "SN-BV-90101",
      description: "15kV Medium Voltage Switchgear Lineup",
      ordered_qty: 1,
      previously_received_qty: 0,
      unit: "EA",
      expected_zone_id: "BAYVIEW-SWGR-01",
      expected_voltage: "480V",
    },
    {
      po_id: "PO-9011",
      vendor: "Sierra Transformer Co.",
      csi_division: "26",
      line_number: 1,
      sku: "TX-2500KVA",
      asset_tag: "TX-202",
      model: "ST-2500-OilFilled",
      serial: "SN-BV-90111",
      description: "2500 kVA Pad-Mount Step-Down Transformer",
      ordered_qty: 1,
      previously_received_qty: 1,
      unit: "EA",
      expected_zone_id: "BAYVIEW-YARD-02",
      expected_voltage: "480V",
    },
  ],
  warehouse: [
    {
      inventory_id: "INV-BV-01",
      asset_tag: "SWG-101",
      po_id: "PO-9010",
      po_line: 1,
      storage_zone_id: "BAYVIEW-YARD-02",
      rack_or_bay: "BAY-A04",
      status: "STAGED",
      target_zone_id: "BAYVIEW-SWGR-01",
      scheduled_activity_id: "ACT-BV-101",
    },
  ],
};

interface Props {
  open: boolean;
  initialTab: RegistryTab;
  onClose: () => void;
  overview: ProjectOverview | null;
  busy?: boolean;
  resolvingKey: string | null;
  handoffError?: string | null;
  onResolveHandoff: (
    handoffId: string,
    selectedEntityId: string,
    decision?: "CONFIRM_ACTION" | "REJECT_FLAG"
  ) => void;
  onProjectImported: (summary: ProjectSummary) => Promise<void> | void;
}

interface AuditChartDatum {
  run: string;
  tool: string;
  verdict: string;
  latency_ms: number;
  confidence_pct: number;
}

function shortToolName(tool: string): string {
  switch (tool) {
    case "verify_site_equipment":
      return "verify";
    case "reconcile_gate_delivery":
      return "gate";
    case "process_site_walk_audio":
      return "walk";
    case "locate_material":
    case "locate_staged_material":
      return "locate";
    case "resolve_human_handoff":
      return "handoff";
    default:
      return tool.slice(0, 10) || "run";
  }
}

function AuditChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: AuditChartDatum }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const datum = payload[0]?.payload;
  if (!datum) return null;

  return (
    <div className="rounded-inner border border-sl-cmd-border bg-sl-cmd px-3 py-2 text-xs text-white space-y-1 shadow-[var(--shadow-card)]">
      <div className="font-medium text-white">{datum.tool || datum.run}</div>
      <div className="text-xs text-sl-cmd-mute">{datum.verdict}</div>
      <div className="flex items-center gap-3 pt-0.5 tabular-figures text-xs">
        <span className="text-sl-brand-bright">{datum.latency_ms}ms</span>
        <span className="text-white">{datum.confidence_pct}% conf</span>
      </div>
    </div>
  );
}

export function ProjectRegistryDialog({
  open,
  initialTab,
  onClose,
  overview,
  busy = false,
  resolvingKey,
  handoffError = null,
  onResolveHandoff,
  onProjectImported,
}: Props) {
  const [tab, setTab] = useState<RegistryTab>(initialTab);
  const [importMode, setImportMode] = useState<ImportMode>("form");
  const [jsonText, setJsonText] = useState<string>(() =>
    JSON.stringify(CUSTOM_PROJECT_SAMPLE, null, 2)
  );
  const [formProjectId, setFormProjectId] = useState("PROJ-BAYVIEW-02");
  const [formProjectName, setFormProjectName] = useState("Bayview Substation Expansion");
  const [formLocation, setFormLocation] = useState("Oakland, CA");
  const [formZoneId, setFormZoneId] = useState("BAYVIEW-SWGR-01");
  const [formZoneName, setFormZoneName] = useState("Switchgear Bay 1");
  const [formZoneLevel, setFormZoneLevel] = useState("Level 1");
  const [formZone2Id, setFormZone2Id] = useState("BAYVIEW-STAGE-02");
  const [formZone2Name, setFormZone2Name] = useState("Temporary Yard Staging");
  const [formPoId, setFormPoId] = useState("PO-9010");
  const [formVendor, setFormVendor] = useState("Pacific Switchgear");
  const [formAssetTag, setFormAssetTag] = useState("SWG-101");
  const [formDescription, setFormDescription] = useState("15kV Medium Voltage Switchgear Lineup");
  const [formQty, setFormQty] = useState("1");

  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [submittalPreview, setSubmittalPreview] = useState<SubmittalParseResult | null>(null);
  const [chartWidth, setChartWidth] = useState<number>(280);
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const chartContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setImportError(null);
      setSubmittalPreview(null);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || tab !== "audit") return;
    const el = chartContainerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const rectWidth = Math.floor(el.getBoundingClientRect().width);
      const innerWidth = Math.max(240, Math.min(680, rectWidth - 24));
      if (rectWidth > 0) {
        setChartWidth(innerWidth);
      }
    };

    updateWidth();

    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => updateWidth());
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, tab]);

  const poLines = overview?.po_lines ?? [];
  const zones = overview?.zones ?? [];
  const warehouse = overview?.warehouse ?? [];
  const handoffs = overview?.open_handoffs ?? [];
  const auditRows = useMemo(() => overview?.audit_ledger ?? [], [overview]);

  const auditChartData = useMemo<AuditChartDatum[]>(() => {
    return auditRows.slice(0, 12).map((a, i) => {
      const conf = typeof a.confidence === "number" ? a.confidence : 0;
      const respObj =
        a.response && typeof a.response === "object"
          ? (a.response as { telemetry?: { latency_ms?: number } })
          : null;
      const lat = typeof respObj?.telemetry?.latency_ms === "number" ? respObj.telemetry.latency_ms : 0;
      const tool = String(a.tool ?? "");
      return {
        run: `#${i + 1} ${shortToolName(tool)}`,
        tool,
        verdict: String(a.verdict ?? ""),
        latency_ms: lat,
        confidence_pct: Math.round(conf * 100),
      };
    });
  }, [auditRows]);

  const tabs: { id: RegistryTab; label: string }[] = [
    { id: "po_lines", label: `PO Lines (${poLines.length})` },
    { id: "zones", label: `Zones (${zones.length})` },
    { id: "warehouse", label: `Warehouse (${warehouse.length})` },
    { id: "handoffs", label: `Handoffs (${handoffs.length})` },
    { id: "audit", label: `Audit (${auditRows.length})` },
    { id: "import", label: "Import project" },
  ];

  function handleTabKeyDown(e: React.KeyboardEvent, idx: number) {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = tabs.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      const targetTab = tabs[nextIdx];
      if (targetTab) {
        setTab(targetTab.id);
        tabRefs.current[nextIdx]?.focus();
      }
    }
  }

  function buildPayloadFromForm(): ProjectImportPayload | null {
    const pid = formProjectId.trim();
    const pname = formProjectName.trim();
    const loc = formLocation.trim() || "Field Site";
    const zid = formZoneId.trim().toUpperCase();
    const zname = formZoneName.trim() || zid;
    const zlevel = formZoneLevel.trim() || "Level 1";
    const poid = formPoId.trim();
    const vendor = formVendor.trim() || "Site Vendor";
    const tag = formAssetTag.trim();
    const desc = formDescription.trim() || tag;
    const qty = Math.max(1, Number.parseInt(formQty, 10) || 1);

    if (!pid) {
      setImportError("Enter a Project ID (e.g. PROJ-MY-SITE-01).");
      return null;
    }
    if (!pname) {
      setImportError("Enter a project name.");
      return null;
    }
    if (!zid) {
      setImportError("Enter at least one room or zone ID.");
      return null;
    }
    if (!poid || !tag) {
      setImportError("Enter both a PO number and an equipment asset tag.");
      return null;
    }

    const z2id = formZone2Id.trim().toUpperCase();
    const z2name = formZone2Name.trim() || z2id;
    const zonesList = [
      {
        zone_id: zid,
        name: zname,
        level: zlevel,
        sheet: "M-101",
        rev: "Rev 1",
        grid: "A-1",
        svg_file: "M-401.svg",
        pin_x: 400,
        pin_y: 225,
      },
    ];
    if (z2id && z2id !== zid) {
      zonesList.push({
        zone_id: z2id,
        name: z2name,
        level: "Ground Yard",
        sheet: "M-301",
        rev: "Rev 1",
        grid: "B-2",
        svg_file: "M-301.svg",
        pin_x: 260,
        pin_y: 210,
      });
    }

    return {
      project_id: pid,
      name: pname,
      location: loc,
      zones: zonesList,
      po_lines: [
        {
          po_id: poid,
          vendor,
          csi_division: "26",
          line_number: 1,
          sku: tag,
          asset_tag: tag,
          description: desc,
          ordered_qty: qty,
          previously_received_qty: 0,
          unit: "EA",
          expected_zone_id: zid,
        },
      ],
    };
  }

  async function submitImportPayload(parsed: ProjectImportPayload) {
    setImportBusy(true);
    try {
      const summary = await importProjectBundle(parsed);
      await onProjectImported(summary);
      onClose();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Could not import project bundle.");
    } finally {
      setImportBusy(false);
    }
  }

  async function handleImportSubmit(e: React.FormEvent) {
    e.preventDefault();
    setImportError(null);

    if (importMode === "form") {
      const payload = buildPayloadFromForm();
      if (!payload) return;
      await submitImportPayload(payload);
      return;
    }

    let parsed: ProjectImportPayload;
    try {
      parsed = JSON.parse(jsonText) as ProjectImportPayload;
    } catch {
      setImportError("Invalid JSON syntax. Fix brackets or quotes before importing.");
      return;
    }

    if (!parsed || typeof parsed.project_id !== "string" || !parsed.project_id.trim()) {
      setImportError("Missing required 'project_id' string (e.g. PROJ-BAYVIEW-02).");
      return;
    }
    if (typeof parsed.name !== "string" || !parsed.name.trim()) {
      setImportError("Missing required 'name' string describing the project.");
      return;
    }
    if (!Array.isArray(parsed.zones) || parsed.zones.length === 0) {
      setImportError("Provide at least one zone entry inside 'zones'.");
      return;
    }
    if (!Array.isArray(parsed.po_lines) || parsed.po_lines.length === 0) {
      setImportError("Provide at least one purchase order line inside 'po_lines'.");
      return;
    }

    await submitImportPayload(parsed);
  }

  async function handleJsonFileUpload(file: File) {
    setImportError(null);
    try {
      const text = await file.text();
      setJsonText(text);
      setImportMode("json");
    } catch {
      setImportError("Could not read selected .json file.");
    }
  }

  async function handleSubmittalPdfUpload(file: File) {
    setImportError(null);
    setSubmittalPreview(null);
    setImportBusy(true);
    try {
      const parsed = await parseSubmittalPdf(file);
      setSubmittalPreview(parsed);
      setImportMode("form");
      const firstTag = parsed.asset_tags[0];
      if (firstTag) {
        setFormAssetTag(firstTag);
      }
      if (parsed.title) {
        setFormDescription(parsed.model ? `${parsed.title} (${parsed.model})` : parsed.title);
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Could not parse submittal PDF.");
    } finally {
      setImportBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!importBusy) onClose();
      }}
      preventClose={importBusy}
      title="Project Truth Registry & Audit Trail"
      subtitle={
        overview
          ? `${overview.project_id} / ${poLines.length} PO lines / ${zones.length} zones`
          : "Loading project index…"
      }
      className="w-[min(880px,calc(100vw-2rem))]"
    >
      <div className="space-y-4 min-w-0">
        <div
          role="tablist"
          aria-label="Project registry sections"
          className="flex flex-wrap items-center gap-1 co-groove p-1"
        >
          {tabs.map((t, idx) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                id={`${baseId}-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`${baseId}-panel-${t.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setTab(t.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`min-h-[44px] px-3 py-1.5 rounded-stock text-xs whitespace-nowrap transition-colors duration-150 ${
                  active
                    ? "bg-sl-surface text-sl-ink font-medium shadow-[var(--edge-stock),var(--cast-stock)]"
                    : "text-sl-secondary font-medium hover:text-sl-ink hover:bg-sl-surface/60"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          id={`${baseId}-panel-${tab}`}
          aria-labelledby={`${baseId}-tab-${tab}`}
          className="min-w-0"
        >
          {tab === "po_lines" && (
            <div className="overflow-x-auto rounded-inner border border-sl-hairline-strong bg-sl-surface">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-sl-recessed text-sl-ink border-b border-sl-hairline-strong text-xs font-semibold">
                  <tr>
                    <th className="py-2.5 px-3">PO</th>
                    <th className="py-2.5 px-3">Tag</th>
                    <th className="py-2.5 px-3">Description</th>
                    <th className="py-2.5 px-3">Expected zone</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sl-hairline">
                  {poLines.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-4 px-3 text-sl-mute">
                        No purchase order lines indexed for this project.
                      </td>
                    </tr>
                  ) : (
                    poLines.map((row, i) => (
                      <tr
                        key={`${String(row.po_id ?? "")}:${String(row.line_number ?? i)}`}
                        className="hover:bg-sl-recessed/50 transition-colors"
                      >
                        <td className="py-2.5 px-3 tabular-figures font-semibold text-sl-ink whitespace-nowrap">
                          {String(row.po_id ?? "")}:{String(row.line_number ?? 1)}
                        </td>
                        <td className="py-2.5 px-3 tabular-figures font-medium text-sl-ink whitespace-nowrap">
                          {String(row.asset_tag ?? "")}
                        </td>
                        <td className="py-2.5 px-3 text-sl-secondary">{String(row.description ?? "")}</td>
                        <td className="py-2.5 px-3 tabular-figures text-sl-secondary whitespace-nowrap">
                          {String(row.expected_zone_id ?? "")}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-figures whitespace-nowrap text-sl-ink">
                          {String(row.previously_received_qty ?? 0)} / {String(row.ordered_qty ?? 0)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === "zones" && (
            <div className="overflow-x-auto rounded-inner border border-sl-hairline-strong bg-sl-surface">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-sl-recessed text-sl-ink border-b border-sl-hairline-strong text-xs font-semibold">
                  <tr>
                    <th className="py-2.5 px-3">Zone ID</th>
                    <th className="py-2.5 px-3">Area name</th>
                    <th className="py-2.5 px-3">Level</th>
                    <th className="py-2.5 px-3">Sheet</th>
                    <th className="py-2.5 px-3">Grid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sl-hairline">
                  {zones.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-4 px-3 text-sl-mute">
                        No drawing zones registered for this project.
                      </td>
                    </tr>
                  ) : (
                    zones.map((z) => (
                      <tr key={z.zone_id} className="hover:bg-sl-recessed/50 transition-colors">
                        <td className="py-2.5 px-3 tabular-figures font-semibold text-sl-ink whitespace-nowrap">
                          {z.zone_id}
                        </td>
                        <td className="py-2.5 px-3 text-sl-secondary">{z.name}</td>
                        <td className="py-2.5 px-3 text-sl-secondary whitespace-nowrap">{z.level}</td>
                        <td className="py-2.5 px-3 tabular-figures text-sl-secondary whitespace-nowrap">
                          {z.sheet} ({z.rev})
                        </td>
                        <td className="py-2.5 px-3 tabular-figures text-sl-mute whitespace-nowrap">
                          {z.grid}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === "warehouse" && (
            <div className="overflow-x-auto rounded-inner border border-sl-hairline-strong bg-sl-surface">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-sl-recessed text-sl-ink border-b border-sl-hairline-strong text-xs font-semibold">
                  <tr>
                    <th className="py-2.5 px-3">Tag</th>
                    <th className="py-2.5 px-3">PO</th>
                    <th className="py-2.5 px-3">Rack / bay</th>
                    <th className="py-2.5 px-3">Target zone</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sl-hairline">
                  {warehouse.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-4 px-3 text-sl-mute">
                        No staged warehouse records indexed for this project.
                      </td>
                    </tr>
                  ) : (
                    warehouse.map((w, i) => (
                      <tr
                        key={String(w.inventory_id ?? `${String(w.asset_tag ?? "")}-${i}`)}
                        className="hover:bg-sl-recessed/50 transition-colors"
                      >
                        <td className="py-2.5 px-3 tabular-figures font-semibold text-sl-ink whitespace-nowrap">
                          {String(w.asset_tag ?? "")}
                        </td>
                        <td className="py-2.5 px-3 tabular-figures text-sl-secondary whitespace-nowrap">
                          {String(w.po_id ?? "")}
                        </td>
                        <td className="py-2.5 px-3 tabular-figures text-sl-ink whitespace-nowrap">
                          {String(w.rack_or_bay ?? "")}
                        </td>
                        <td className="py-2.5 px-3 tabular-figures text-sl-secondary whitespace-nowrap">
                          {String(w.target_zone_id ?? "")}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-stock bg-sl-recessed text-xs font-medium text-sl-ink">
                            {String(w.status ?? "")}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === "handoffs" && (
            <div className="space-y-3">
              {handoffError && (
                <div
                  role="alert"
                  className="rounded-inner border border-sl-hold/40 bg-sl-hold-tint px-3.5 py-2.5 text-xs font-medium text-sl-hold"
                >
                  {handoffError}
                </div>
              )}

              {handoffs.length === 0 ? (
                <p className="text-xs text-sl-mute rounded-inner bg-sl-recessed p-4">
                  No items waiting for human review on this site.
                </p>
              ) : (
                <ul className="space-y-2.5 text-xs">
                  {handoffs.map((h, idx) => {
                    const hid = String(h.handoff_id ?? "");
                    const candidates = Array.isArray(h.candidates)
                      ? (h.candidates as Array<{ entity_id?: string; label?: string }>)
                      : [];
                    return (
                      <li
                        key={hid || idx}
                        className="rounded-inner bg-sl-recessed p-4 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-sl-ink tabular-figures">
                            {hid}
                          </span>
                          <span className="text-xs px-2 py-0.5 rounded-stock bg-sl-surface text-sl-secondary">
                            {String(h.tool ?? "")}
                          </span>
                        </div>
                        <p className="text-sl-secondary leading-relaxed">{String(h.reason ?? "")}</p>
                        {candidates.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {candidates.map((c, cIdx) => {
                              const eid = String(c.entity_id ?? "");
                              const actionKey = `${hid}:${eid}`;
                              return (
                                <Button
                                  key={eid || cIdx}
                                  size="sm"
                                  variant="default"
                                  disabled={busy || resolvingKey !== null}
                                  onClick={() => onResolveHandoff(hid, eid, "CONFIRM_ACTION")}
                                  className="min-h-[44px] whitespace-normal h-auto text-left"
                                >
                                  {resolvingKey === actionKey
                                    ? "Confirming…"
                                    : `Confirm: ${String(c.label ?? eid)}`}
                                </Button>
                              );
                            })}
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy || resolvingKey !== null}
                              onClick={() => onResolveHandoff(hid, hid, "REJECT_FLAG")}
                              className="min-h-[44px]"
                            >
                              {resolvingKey === `${hid}:${hid}`
                                ? "Flagging…"
                                : "None of these / Flag for PM"}
                            </Button>
                          </div>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy || resolvingKey !== null}
                            onClick={() => onResolveHandoff(hid, hid, "REJECT_FLAG")}
                            className="min-h-[44px]"
                          >
                            {resolvingKey === `${hid}:${hid}`
                              ? "Closing…"
                              : "Acknowledge & close review"}
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {tab === "audit" && (
            <div className="space-y-4 min-w-0">
              {auditRows.length > 0 && (
                <div className="rounded-inner bg-sl-recessed p-4 space-y-2.5 min-w-0 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-medium text-sl-ink">
                      Recent check speed &amp; certainty
                    </h3>
                    <div className="flex items-center gap-3 text-xs text-sl-secondary">
                      <span className="inline-flex items-center gap-1.5">
                        <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full bg-sl-brand" />
                        Latency (ms)
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full bg-sl-ink" />
                        Confidence (%)
                      </span>
                    </div>
                  </div>
                  <div
                    ref={chartContainerRef}
                    role="img"
                    className="w-full max-w-full overflow-x-auto rounded-inner bg-sl-surface p-3"
                    aria-label="Verification latency and confidence chart"
                  >
                    <BarChart
                      width={chartWidth}
                      height={190}
                      data={auditChartData}
                      margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-rule)" vertical={false} />
                      <XAxis
                        dataKey="run"
                        tick={{ fontSize: 11, fill: "var(--color-muted)" }}
                        axisLine={{ stroke: "var(--color-rule)" }}
                        tickLine={false}
                      />
                      <YAxis
                        yAxisId="ms"
                        orientation="left"
                        tick={{ fontSize: 11, fill: "var(--color-muted)" }}
                        axisLine={false}
                        tickLine={false}
                        width={38}
                      />
                      <YAxis
                        yAxisId="pct"
                        orientation="right"
                        domain={[0, 100]}
                        tick={{ fontSize: 11, fill: "var(--color-muted)" }}
                        axisLine={false}
                        tickLine={false}
                        unit="%"
                        width={40}
                      />
                      <Tooltip content={<AuditChartTooltip />} cursor={{ fill: "oklch(23% 0.035 245 / 0.05)" }} />
                      <Bar
                        yAxisId="ms"
                        dataKey="latency_ms"
                        name="Latency (ms)"
                        fill="var(--color-accent)"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={26}
                        isAnimationActive={false}
                      />
                      <Bar
                        yAxisId="pct"
                        dataKey="confidence_pct"
                        name="Confidence (%)"
                        fill="var(--color-ink)"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={26}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto rounded-inner border border-sl-hairline-strong bg-sl-surface">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-sl-recessed text-sl-ink border-b border-sl-hairline-strong text-xs font-semibold">
                    <tr>
                      <th className="py-2.5 px-3">Verdict</th>
                      <th className="py-2.5 px-3">Tool</th>
                      <th className="py-2.5 px-3">Conf.</th>
                      <th className="py-2.5 px-3">Latency / cost</th>
                      <th className="py-2.5 px-3">Evidence hash</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sl-hairline">
                    {auditRows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-4 px-3 text-sl-mute">
                          No inspection checks recorded yet for this project.
                        </td>
                      </tr>
                    ) : (
                      auditRows.map((a, i) => {
                        const conf = typeof a.confidence === "number" ? a.confidence : 0;
                        const hash = String(a.evidence_hash ?? "");
                        const respObj =
                          a.response && typeof a.response === "object"
                            ? (a.response as { telemetry?: { latency_ms?: number; estimated_cost_usd?: number } })
                            : null;
                        const lat = respObj?.telemetry?.latency_ms;
                        const cost = respObj?.telemetry?.estimated_cost_usd;
                        return (
                          <tr
                            key={String(a.request_id ?? `${hash}-${i}`)}
                            className="hover:bg-sl-recessed/50 transition-colors"
                          >
                            <td className="py-2.5 px-3 font-semibold text-sl-ink whitespace-nowrap">
                              {String(a.verdict ?? "")}
                            </td>
                            <td className="py-2.5 px-3 text-sl-secondary whitespace-nowrap">
                              {String(a.tool ?? "")}
                            </td>
                            <td className="py-2.5 px-3 tabular-figures text-sl-secondary whitespace-nowrap">
                              {(conf * 100).toFixed(0)}%
                            </td>
                            <td className="py-2.5 px-3 tabular-figures text-sl-secondary whitespace-nowrap">
                              {lat != null ? `${lat}ms` : "-"}
                              {cost != null ? ` / $${cost.toFixed(5)}` : ""}
                            </td>
                            <td
                              className="py-2.5 px-3 tabular-figures text-sl-mute truncate max-w-[200px]"
                              title={hash}
                            >
                              {hash.slice(0, 22)}…
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "import" && (
            <form onSubmit={(e) => void handleImportSubmit(e)} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap max-w-full co-groove p-1 gap-1" role="group" aria-label="Import mode">
                  <button
                    type="button"
                    aria-pressed={importMode === "form"}
                    onClick={() => {
                      setImportMode("form");
                      setImportError(null);
                    }}
                    className={`min-h-[44px] px-3 py-1.5 rounded-stock text-xs font-medium transition-colors ${
                      importMode === "form"
                        ? "bg-sl-surface text-sl-ink shadow-[var(--edge-stock),var(--cast-stock)]"
                        : "text-sl-secondary hover:text-sl-ink"
                    }`}
                  >
                    Quick-add jobsite form
                  </button>
                  <button
                    type="button"
                    aria-pressed={importMode === "json"}
                    onClick={() => {
                      setImportMode("json");
                      setImportError(null);
                    }}
                    className={`min-h-[44px] px-3 py-1.5 rounded-stock text-xs font-medium transition-colors ${
                      importMode === "json"
                        ? "bg-sl-surface text-sl-ink shadow-[var(--edge-stock),var(--cast-stock)]"
                        : "text-sl-secondary hover:text-sl-ink"
                    }`}
                  >
                    Paste or upload JSON
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={importBusy}
                    onClick={() => {
                      const z0 = CUSTOM_PROJECT_SAMPLE.zones[0];
                      const z1 = CUSTOM_PROJECT_SAMPLE.zones[1];
                      const p0 = CUSTOM_PROJECT_SAMPLE.po_lines[0];
                      setFormProjectId(CUSTOM_PROJECT_SAMPLE.project_id);
                      setFormProjectName(CUSTOM_PROJECT_SAMPLE.name);
                      setFormLocation(CUSTOM_PROJECT_SAMPLE.location);
                      if (z0) {
                        setFormZoneId(z0.zone_id);
                        setFormZoneName(z0.name);
                        setFormZoneLevel(z0.level);
                      }
                      if (z1) {
                        setFormZone2Id(z1.zone_id);
                        setFormZone2Name(z1.name);
                      }
                      if (p0) {
                        setFormPoId(p0.po_id);
                        setFormVendor(p0.vendor);
                        setFormAssetTag(p0.asset_tag);
                        setFormDescription(p0.description);
                        setFormQty(String(p0.ordered_qty));
                      }
                      setJsonText(JSON.stringify(CUSTOM_PROJECT_SAMPLE, null, 2));
                      setImportError(null);
                    }}
                    className="min-h-[44px]"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-sl-brand" strokeWidth={1.75} aria-hidden="true" />
                    Load sample template
                  </Button>

                  <label className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 co-btn-card text-xs font-medium text-sl-ink cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--color-focus)]">
                    <FileUp className="w-3.5 h-3.5 text-sl-brand" strokeWidth={1.75} aria-hidden="true" />
                    <span>Upload .json file</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      disabled={importBusy}
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.currentTarget.value = "";
                        if (f) void handleJsonFileUpload(f);
                      }}
                    />
                  </label>

                  <label className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 co-btn-card text-xs font-medium text-sl-ink cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--color-focus)]">
                    <FileText className="w-3.5 h-3.5 text-sl-brand" strokeWidth={1.75} aria-hidden="true" />
                    <span>Parse submittal .pdf</span>
                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      disabled={importBusy}
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.currentTarget.value = "";
                        if (f) void handleSubmittalPdfUpload(f);
                      }}
                    />
                  </label>
                </div>
              </div>

              {submittalPreview && (
                <div className="rounded-inner border border-sl-brand/35 bg-sl-brand-tint p-3 space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-sl-ink tabular-figures">
                      Spec sheet read offline: {submittalPreview.submittal_id} · CSI Div {submittalPreview.csi_division}
                    </span>
                    <span className="text-sl-secondary tabular-figures">
                      {submittalPreview.page_count} page{submittalPreview.page_count === 1 ? "" : "s"}
                    </span>
                  </div>
                  <p className="text-sl-secondary">
                    {submittalPreview.title}
                    {submittalPreview.asset_tags.length > 0 && (
                      <> · Tags: <strong className="text-sl-ink">{submittalPreview.asset_tags.join(", ")}</strong></>
                    )}
                    {Object.keys(submittalPreview.key_specs).length > 0 && (
                      <> · Specs: {Object.entries(submittalPreview.key_specs).map(([k, v]) => `${k}=${String(v)}`).join(", ")}</>
                    )}
                  </p>
                </div>
              )}

              {importMode === "form" ? (
                <div className="space-y-3 rounded-inner border border-sl-hairline-strong bg-sl-recessed p-4">
                  <p className="text-xs text-sl-secondary leading-relaxed">
                    Add your jobsite, one drawing zone, and one purchase order line without writing JSON.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label htmlFor={`${baseId}-form-pid`} className="block text-xs font-medium text-sl-ink">
                        Project ID
                      </label>
                      <Input
                        id={`${baseId}-form-pid`}
                        value={formProjectId}
                        onChange={(e) => setFormProjectId(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`${baseId}-form-pname`} className="block text-xs font-medium text-sl-ink">
                        Project name
                      </label>
                      <Input
                        id={`${baseId}-form-pname`}
                        value={formProjectName}
                        onChange={(e) => setFormProjectName(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`${baseId}-form-loc`} className="block text-xs font-medium text-sl-ink">
                        Location
                      </label>
                      <Input
                        id={`${baseId}-form-loc`}
                        value={formLocation}
                        onChange={(e) => setFormLocation(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label htmlFor={`${baseId}-form-zid`} className="block text-xs font-medium text-sl-ink">
                        Zone ID
                      </label>
                      <Input
                        id={`${baseId}-form-zid`}
                        value={formZoneId}
                        onChange={(e) => setFormZoneId(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`${baseId}-form-zname`} className="block text-xs font-medium text-sl-ink">
                        Zone / room name
                      </label>
                      <Input
                        id={`${baseId}-form-zname`}
                        value={formZoneName}
                        onChange={(e) => setFormZoneName(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`${baseId}-form-zlevel`} className="block text-xs font-medium text-sl-ink">
                        Floor / level
                      </label>
                      <Input
                        id={`${baseId}-form-zlevel`}
                        value={formZoneLevel}
                        onChange={(e) => setFormZoneLevel(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor={`${baseId}-form-z2id`} className="block text-xs font-medium text-sl-ink">
                        Second room / staging zone (optional, tests wrong-room catches)
                      </label>
                      <Input
                        id={`${baseId}-form-z2id`}
                        value={formZone2Id}
                        onChange={(e) => setFormZone2Id(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`${baseId}-form-z2name`} className="block text-xs font-medium text-sl-ink">
                        Second room name (optional)
                      </label>
                      <Input
                        id={`${baseId}-form-z2name`}
                        value={formZone2Name}
                        onChange={(e) => setFormZone2Name(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="space-y-1">
                      <label htmlFor={`${baseId}-form-poid`} className="block text-xs font-medium text-sl-ink">
                        PO number
                      </label>
                      <Input
                        id={`${baseId}-form-poid`}
                        value={formPoId}
                        onChange={(e) => setFormPoId(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`${baseId}-form-vendor`} className="block text-xs font-medium text-sl-ink">
                        Vendor
                      </label>
                      <Input
                        id={`${baseId}-form-vendor`}
                        value={formVendor}
                        onChange={(e) => setFormVendor(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`${baseId}-form-tag`} className="block text-xs font-medium text-sl-ink">
                        Asset tag
                      </label>
                      <Input
                        id={`${baseId}-form-tag`}
                        value={formAssetTag}
                        onChange={(e) => setFormAssetTag(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`${baseId}-form-qty`} className="block text-xs font-medium text-sl-ink">
                        Ordered qty
                      </label>
                      <Input
                        id={`${baseId}-form-qty`}
                        type="number"
                        min={1}
                        value={formQty}
                        onChange={(e) => setFormQty(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor={`${baseId}-form-desc`} className="block text-xs font-medium text-sl-ink">
                      Equipment description
                    </label>
                    <Input
                      id={`${baseId}-form-desc`}
                      value={formDescription}
                      onChange={(e) => setFormDescription(e.target.value)}
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <label htmlFor="project-import-json" className="block text-xs font-semibold text-sl-ink">
                      Project bundle JSON
                    </label>
                    <span className="text-sl-mute">
                      Requires project_id, name, zones, and po_lines
                    </span>
                  </div>
                  <textarea
                    id="project-import-json"
                    rows={10}
                    spellCheck={false}
                    autoComplete="off"
                    aria-invalid={Boolean(importError)}
                    aria-describedby={importError ? "project-import-error" : undefined}
                    value={jsonText}
                    onChange={(e) => {
                      setJsonText(e.target.value);
                      if (importError) setImportError(null);
                    }}
                    className="w-full rounded-inner border border-sl-cmd-border bg-sl-cmd p-4 font-mono text-base sm:text-xs text-white leading-relaxed tabular-figures focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
                  />
                </div>
              )}

              {importError && (
                <p id="project-import-error" role="alert" className="text-xs font-medium text-sl-hold">
                  {importError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-3">
                {importMode === "form" && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={importBusy}
                    onClick={() => {
                      const payload = buildPayloadFromForm();
                      if (payload) {
                        setJsonText(JSON.stringify(payload, null, 2));
                        setImportMode("json");
                        setImportError(null);
                      }
                    }}
                    className="min-h-[44px]"
                  >
                    Preview as JSON
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={importBusy}
                  onClick={onClose}
                  className="min-h-[44px]"
                >
                  Cancel
                </Button>
                <Button type="submit" variant="brand" size="sm" disabled={importBusy} className="min-h-[44px]">
                  {importBusy ? "Importing…" : "Import & switch project"}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </Dialog>
  );
}
