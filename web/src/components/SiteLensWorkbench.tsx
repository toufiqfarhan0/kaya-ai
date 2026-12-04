"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  AlertOctagon,
  Check,
  CheckCircle2,
  Copy,
  Database,
  FileText,
  HelpCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { HintTooltip } from "@/components/ui/tooltip";
import {
  formatActionHeadline,
  formatSourceLabel,
  formatVerdictHeadline,
} from "@/lib/formatters";
import { DeliveryDiffTable } from "@/components/DeliveryDiffTable";
import { ActiveTab, FieldCapture } from "@/components/FieldCapture";
import { FloorplanOverlay } from "@/components/FloorplanOverlay";
import { McpInspectorDrawer } from "@/components/McpInspectorDrawer";
import { ProjectRegistryDialog, RegistryTab } from "@/components/ProjectRegistryDialog";
import { SiteWalkLedger } from "@/components/SiteWalkLedger";
import { copyTextSafe } from "@/lib/clipboard";
import {
  fetchHealth,
  fetchOverview,
  listProjects,
  locateMaterial,
  processTranscriptMemo,
  resolveHandoff,
  runDemoScenario,
  uploadEquipmentPhoto,
  uploadPackingSlip,
  uploadSiteWalkAudio,
} from "@/lib/api";
import type { ProjectOverview, ProjectSummary, SiteLensResponse } from "@/lib/types";

type PresetSeverity = "critical" | "ok" | "warn";
type VerdictTone = "critical" | "ok" | "warn";

const UVICORN_LAUNCH_CMD = "uvicorn app.main:app --port 8000";

const SCENARIO_TAB_MAP: Record<string, ActiveTab> = {
  ch4b_wrong_floor: "equipment",
  gen01_verified: "equipment",
  glare_ambiguous: "equipment",
  pmp999_unmatched: "equipment",
  po4422_short_delivery: "delivery",
  sitewalk_audio: "sitewalk",
};

const WORKBENCH_PRESETS: {
  id: string;
  label: string;
  badge: string;
  severity: PresetSeverity;
}[] = [
  { id: "ch4b_wrong_floor", label: "Chiller CH-4B in Room 302", badge: "Wrong floor", severity: "critical" },
  { id: "po4422_short_delivery", label: "Gate B slip PO-4422", badge: "Short -2", severity: "critical" },
  { id: "sitewalk_audio", label: "Level 2 site-walk memo", badge: "Ambiguous", severity: "warn" },
  { id: "gen01_verified", label: "Generator GEN-01 yard pad", badge: "Verified", severity: "ok" },
  { id: "glare_ambiguous", label: "Blurry nameplate hold", badge: "Ask human", severity: "warn" },
  { id: "pmp999_unmatched", label: "Unknown pump PMP-999", badge: "No guess", severity: "warn" },
];

const CRITICAL_VERDICTS = new Set([
  "WRONG_LOCATION_CRITICAL",
  "SHORT_SHIPMENT_HOLD",
  "OVER_SHIPMENT",
  "SPEC_MISMATCH",
  "WRONG_ITEM_HOLD",
]);

const VERIFIED_VERDICTS = new Set(["VERIFIED_MATCH", "DELIVERY_COMPLETE"]);

const REVIEW_VERDICTS = new Set([
  "AMBIGUOUS_HANDOFF",
  "CONTAINS_AMBIGUITIES_REVIEW",
  "UNMATCHED_FLAG",
]);

function getVerdictTone(result: SiteLensResponse): VerdictTone {
  if (CRITICAL_VERDICTS.has(result.verdict)) return "critical";
  if (VERIFIED_VERDICTS.has(result.verdict)) return "ok";
  if (result.needs_human_review || REVIEW_VERDICTS.has(result.verdict)) return "warn";
  if (result.status === "OK") return "ok";
  if (result.status === "ACTION_REQUIRED") return "critical";
  return "warn";
}

const VERDICT_BANNER_CLASSES: Record<
  VerdictTone,
  {
    container: string;
    headline: string;
    meterFill: string;
    dot: string;
  }
> = {
  critical: {
    container: "border-b border-sl-brand/35 bg-sl-brand-tint",
    headline: "text-sl-brand",
    meterFill: "bg-sl-brand",
    dot: "bg-sl-brand",
  },
  ok: {
    container: "border-b border-sl-hairline-strong bg-sl-recessed",
    headline: "text-sl-ink",
    meterFill: "bg-sl-ink",
    dot: "bg-sl-ink",
  },
  warn: {
    container: "border-b border-sl-hairline-strong bg-sl-recessed",
    headline: "text-sl-ink",
    meterFill: "bg-sl-secondary",
    dot: "bg-sl-secondary",
  },
};

const PRESET_DOT_CLASSES: Record<PresetSeverity, string> = {
  critical: "bg-sl-brand",
  ok: "bg-sl-ink",
  warn: "bg-sl-secondary",
};

const PRESET_BADGE_CLASSES: Record<PresetSeverity, string> = {
  critical: "text-sl-brand font-semibold",
  ok: "text-sl-ink font-semibold",
  warn: "text-sl-secondary font-medium",
};

function LoadingSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Running inspection"
      className="p-5 space-y-4 motion-safe:animate-pulse"
    >
      <div className="space-y-2 border-b border-sl-hairline pb-4">
        <div className="h-4 w-48 rounded-md bg-sl-recessed" />
        <div className="h-3.5 w-full rounded-md bg-sl-recessed" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="aspect-[16/9] rounded-md bg-sl-recessed" />
        <div className="aspect-[16/9] rounded-md bg-sl-recessed" />
      </div>
    </div>
  );
}

interface WorkbenchProps {
  externalTrigger?: { scenarioId: string; nonce: number } | null;
  onOverviewChange?: (overview: ProjectOverview | null) => void;
}

export function SiteLensWorkbench({ externalTrigger, onOverviewChange }: WorkbenchProps) {
  const [activeProjectId, setActiveProjectId] = useState("PROJ-HORIZON-DC1");
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [overview, setOverview] = useState<ProjectOverview | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("equipment");
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);
  const [result, setResult] = useState<SiteLensResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [resolvingKey, setResolvingKey] = useState<string | null>(null);
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [backendMode, setBackendMode] = useState<"local" | "hybrid" | null>(null);
  const [registryOpen, setRegistryOpen] = useState(false);
  const [registryTab, setRegistryTab] = useState<RegistryTab>("po_lines");
  const [copiedHash, setCopiedHash] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  // Separate sequence counters prevent overlapping handoff and inspection calls from locking each other
  const actionSeqRef = useRef(0);
  const handoffSeqRef = useRef(0);
  const lastTriggerNonceRef = useRef(0);
  const lastFailedRetryRef = useRef<(() => Promise<void>) | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cmdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setCopiedHash(false);
  }, [result?.request_id]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (cmdTimerRef.current) clearTimeout(cmdTimerRef.current);
    };
  }, []);

  const suggestedTags = useMemo(() => {
    const raw = (overview?.po_lines ?? [])
      .map((r) => String(r.asset_tag ?? "").trim())
      .filter(Boolean);
    return Array.from(new Set(raw));
  }, [overview]);

  const refreshOverview = useCallback(
    async (projectId: string, seq?: number, surfaceError = false) => {
      if (surfaceError) {
        setErrorMsg(null);
      }
      try {
        const [ov, projList, health] = await Promise.all([
          fetchOverview(projectId),
          listProjects().catch(() => [] as ProjectSummary[]),
