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
