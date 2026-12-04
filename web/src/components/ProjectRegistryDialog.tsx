"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { importProjectBundle } from "@/lib/api";
import type { ProjectImportPayload, ProjectOverview, ProjectSummary } from "@/lib/types";

export type RegistryTab =
  | "po_lines"
  | "zones"
  | "warehouse"
  | "handoffs"
  | "audit"
  | "import";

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
    <div className="rounded-none border border-sl-cmd-border bg-sl-cmd px-3 py-2 text-xs text-white space-y-1">
      <div className="font-semibold text-white">{datum.tool || datum.run}</div>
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
  const [jsonText, setJsonText] = useState<string>(() =>
    JSON.stringify(CUSTOM_PROJECT_SAMPLE, null, 2)
  );
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [chartWidth, setChartWidth] = useState<number>(680);
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const chartContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setImportError(null);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || tab !== "audit") return;
    const el = chartContainerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const measured = Math.floor(el.getBoundingClientRect().width);
      if (measured > 120) {
        setChartWidth(measured);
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

  async function handleImportSubmit(e: React.FormEvent) {
    e.preventDefault();
    setImportError(null);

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
      <div className="space-y-4">
        <div
          role="tablist"
          aria-label="Project registry sections"
          className="flex flex-wrap items-center gap-0 rounded-none border border-sl-hairline-strong bg-sl-recessed divide-x divide-sl-hairline-strong"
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
                className={`min-h-[38px] px-3 py-1.5 rounded-none text-xs whitespace-nowrap transition-colors duration-150 ${
                  active
                    ? "bg-sl-surface text-sl-ink font-bold border-b-2 border-sl-brand"
                    : "text-sl-secondary font-medium hover:text-sl-ink hover:bg-sl-surface/70"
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
        >
          {tab === "po_lines" && (
            <div className="overflow-x-auto rounded-none border border-sl-hairline-strong bg-sl-surface">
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
            <div className="overflow-x-auto rounded-none border border-sl-hairline-strong bg-sl-surface">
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
            <div className="overflow-x-auto rounded-none border border-sl-hairline-strong bg-sl-surface">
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
                          <span className="inline-flex items-center px-2 py-0.5 rounded-none border border-sl-hairline-strong bg-sl-recessed text-xs font-medium text-sl-ink">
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
                  className="rounded-none border border-sl-brand bg-sl-brand-tint px-3.5 py-2.5 text-xs font-semibold text-sl-brand"
                >
                  {handoffError}
                </div>
              )}

              {handoffs.length === 0 ? (
                <p className="text-xs text-sl-mute border border-sl-hairline-strong rounded-none bg-sl-recessed p-4">
                  Zero open human review handoffs for this project.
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
                        className="rounded-none border border-sl-hairline-strong bg-sl-recessed p-3.5 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-sl-ink tabular-figures">
                            {hid}
                          </span>
                          <span className="text-xs px-2 py-0.5 rounded-none bg-sl-surface border border-sl-hairline-strong text-sl-secondary">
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
                                  className="whitespace-normal h-auto text-left"
                                >
                                  {resolvingKey === actionKey
                                    ? "Confirming…"
                                    : `Confirm: ${String(c.label ?? eid)}`}
                                </Button>
                              );
                            })}
                          </div>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy || resolvingKey !== null}
                            onClick={() => onResolveHandoff(hid, hid, "REJECT_FLAG")}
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
            <div className="space-y-4">
              {auditRows.length > 0 && (
                <div className="rounded-none border border-sl-hairline-strong bg-sl-recessed p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-sl-ink">
                      Verification latency and confidence telemetry
                    </h3>
                    <div className="flex items-center gap-3 text-xs text-sl-secondary">
                      <span className="inline-flex items-center gap-1.5">
                        <span aria-hidden="true" className="w-2.5 h-2.5 rounded-none bg-sl-brand" />
                        Latency (ms)
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span aria-hidden="true" className="w-2.5 h-2.5 rounded-none bg-sl-ink" />
                        Confidence (%)
                      </span>
                    </div>
                  </div>
                  <div
                    ref={chartContainerRef}
                    role="img"
                    className="w-full overflow-x-auto rounded-none border border-sl-hairline-strong bg-sl-surface p-2"
                    aria-label="Verification latency and confidence chart"
                  >
                    <BarChart
                      width={chartWidth}
                      height={190}
                      data={auditChartData}
                      margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#d2cfc5" vertical={false} />
                      <XAxis
                        dataKey="run"
                        tick={{ fontSize: 12, fill: "#595750" }}
                        axisLine={{ stroke: "#9e9b90" }}
                        tickLine={false}
                      />
                      <YAxis
                        yAxisId="ms"
                        orientation="left"
                        tick={{ fontSize: 12, fill: "#595750" }}
                        axisLine={false}
                        tickLine={false}
                        width={42}
                      />
                      <YAxis
                        yAxisId="pct"
                        orientation="right"
                        domain={[0, 100]}
                        tick={{ fontSize: 12, fill: "#595750" }}
                        axisLine={false}
                        tickLine={false}
                        unit="%"
                        width={44}
                      />
                      <Tooltip content={<AuditChartTooltip />} cursor={{ fill: "rgba(17, 17, 17, 0.04)" }} />
                      <Bar
                        yAxisId="ms"
                        dataKey="latency_ms"
                        name="Latency (ms)"
                        fill="#b8330a"
                        radius={[0, 0, 0, 0]}
                        maxBarSize={26}
                        isAnimationActive={false}
                      />
                      <Bar
                        yAxisId="pct"
                        dataKey="confidence_pct"
                        name="Confidence (%)"
                        fill="#111111"
                        radius={[0, 0, 0, 0]}
                        maxBarSize={26}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto rounded-none border border-sl-hairline-strong bg-sl-surface">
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
            <form onSubmit={(e) => void handleImportSubmit(e)} className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-sl-secondary">
                  Paste a project JSON bundle (zones, PO lines, optional warehouse staging) to run
                  SiteLens against your own project truth.
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={importBusy}
                  onClick={() => {
                    setJsonText(JSON.stringify(CUSTOM_PROJECT_SAMPLE, null, 2));
                    setImportError(null);
                  }}
                >
                  Reset substation sample
                </Button>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="project-import-json" className="block text-xs font-semibold text-sl-ink">
                  Project bundle JSON
                </label>
                <textarea
                  id="project-import-json"
                  rows={11}
                  spellCheck={false}
                  autoComplete="off"
                  aria-invalid={Boolean(importError)}
                  aria-describedby={importError ? "project-import-error" : undefined}
                  value={jsonText}
                  onChange={(e) => {
                    setJsonText(e.target.value);
                    if (importError) setImportError(null);
                  }}
                  className="w-full rounded-none border border-sl-cmd-border bg-sl-cmd p-3.5 font-mono text-base sm:text-xs text-white leading-relaxed tabular-figures outline-none focus:border-sl-brand"
                />
                {importError && (
                  <p id="project-import-error" role="alert" className="text-xs font-semibold text-sl-brand">
                    {importError}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-3">
                <Button type="button" variant="outline" size="sm" disabled={importBusy} onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" variant="brand" size="sm" disabled={importBusy}>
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
