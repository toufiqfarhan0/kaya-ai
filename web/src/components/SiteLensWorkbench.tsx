"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  AlertOctagon,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Copy,
  Database,
  FileDown,
  FileText,
  HelpCircle,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Terminal,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { HintTooltip } from "@/components/ui/tooltip";
import {
  buildCrewBriefText,
  buildHoldReportMarkdown,
  formatActionHeadline,
  formatCrewGuidance,
  formatSourceLabel,
  formatVerdictHeadline,
} from "@/lib/formatters";
import { DeliveryDiffTable } from "@/components/DeliveryDiffTable";
import { ActiveTab, FieldCapture } from "@/components/FieldCapture";
import { McpInspectorDrawer } from "@/components/McpInspectorDrawer";
import { ProjectRegistryDialog, RegistryTab } from "@/components/ProjectRegistryDialog";
import { SiteSpatialStage } from "@/components/SiteSpatialStage";
import { SiteWalkLedger } from "@/components/SiteWalkLedger";
import { ZoneContextCard } from "@/components/ZoneContextCard";
import { copyTextSafe } from "@/lib/clipboard";
import {
  fetchHealth,
  fetchOverview,
  fetchZoneContext,
  listProjects,
  locateMaterial,
  processTranscriptMemo,
  resolveHandoff,
  runDemoScenario,
  uploadEquipmentPhoto,
  uploadPackingSlip,
  uploadSiteWalkAudio,
} from "@/lib/api";
import type { ProjectOverview, ProjectSummary, SiteLensResponse, ZoneContext } from "@/lib/types";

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
  { id: "po4422_short_delivery", label: "Gate B slip PO-4422", badge: "2 missing", severity: "critical" },
  { id: "sitewalk_audio", label: "Level 2 site-walk memo", badge: "Pick 2A or 2B", severity: "warn" },
  { id: "gen01_verified", label: "Generator GEN-01 yard pad", badge: "Verified", severity: "ok" },
  { id: "glare_ambiguous", label: "Blurry nameplate hold", badge: "Retake photo", severity: "warn" },
  { id: "pmp999_unmatched", label: "Unknown pump PMP-999", badge: "Not on order", severity: "warn" },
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
    container: "border-b border-sl-hold/30 bg-sl-hold-tint",
    headline: "text-sl-hold",
    meterFill: "bg-sl-hold",
    dot: "bg-sl-hold",
  },
  ok: {
    container: "border-b border-sl-hairline bg-sl-recessed",
    headline: "text-sl-ink",
    meterFill: "bg-sl-brand",
    dot: "bg-sl-brand",
  },
  warn: {
    container: "border-b border-sl-hairline bg-sl-recessed",
    headline: "text-sl-ink",
    meterFill: "bg-sl-secondary",
    dot: "bg-sl-secondary",
  },
};

const PRESET_DOT_CLASSES: Record<PresetSeverity, string> = {
  critical: "bg-sl-hold",
  ok: "bg-sl-brand",
  warn: "bg-sl-secondary",
};

const PRESET_BADGE_CLASSES: Record<PresetSeverity, string> = {
  critical: "text-sl-hold font-medium",
  ok: "text-sl-brand font-medium",
  warn: "text-sl-secondary font-medium",
};

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError")
  );
}

function LoadingState({ onCancel }: { onCancel: () => void }) {
  return (
    <div
      aria-busy="true"
      aria-label="Running inspection"
      className="p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-inner border border-sl-hairline-strong bg-sl-recessed px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Loader2
            className="w-4 h-4 text-sl-brand shrink-0 motion-safe:animate-spin"
            strokeWidth={2}
            aria-hidden="true"
          />
          <span className="text-xs sm:text-sm font-medium text-sl-ink">
            Checking capture against specs &amp; drawings… Hiding worker faces first
          </span>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onCancel}
          className="min-h-[44px] shrink-0"
        >
          <X className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          Cancel
        </Button>
      </div>

      <div className="space-y-4 motion-safe:animate-pulse" aria-hidden="true">
        <div className="space-y-2 border-b border-sl-hairline pb-4">
          <div className="h-4 w-48 rounded-md bg-sl-recessed" />
          <div className="h-3.5 w-full rounded-md bg-sl-recessed" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="aspect-[16/9] rounded-md bg-sl-recessed" />
          <div className="aspect-[16/9] rounded-md bg-sl-recessed" />
        </div>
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
  const [fetchedZoneContext, setFetchedZoneContext] = useState<ZoneContext | null>(null);
  const [busy, setBusy] = useState(false);
  const [resolvingKey, setResolvingKey] = useState<string | null>(null);
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [backendMode, setBackendMode] = useState<"local" | "hybrid" | null>(null);
  const [registryOpen, setRegistryOpen] = useState(false);
  const [registryTab, setRegistryTab] = useState<RegistryTab>("po_lines");
  const [copiedHash, setCopiedHash] = useState(false);
  const [copiedBrief, setCopiedBrief] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [auditDetailsOpen, setAuditDetailsOpen] = useState(false);

  // Separate sequence counters prevent overlapping overview, handoff, and inspection calls from clobbering each other
  const actionSeqRef = useRef(0);
  const overviewSeqRef = useRef(0);
  const handoffSeqRef = useRef(0);
  const activeProjectIdRef = useRef(activeProjectId);
  activeProjectIdRef.current = activeProjectId;
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastTriggerNonceRef = useRef(0);
  const lastFailedRetryRef = useRef<(() => Promise<void>) | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const briefTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cmdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setCopiedHash(false);
    setCopiedBrief(false);
    setAuditDetailsOpen(false);
  }, [result?.request_id]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (briefTimerRef.current) clearTimeout(briefTimerRef.current);
      if (cmdTimerRef.current) clearTimeout(cmdTimerRef.current);
    };
  }, []);

  // Optional zone context enrichment when result has a target/expected zone without embedded context
  useEffect(() => {
    if (!result || result.matched_entities.length === 0) {
      setFetchedZoneContext(null);
      return;
    }
    const entity = result.matched_entities[0];
    if (!entity) {
      setFetchedZoneContext(null);
      return;
    }
    const hasEmbedded =
      Array.isArray(entity.nearby_in_storage_zone) ||
      Array.isArray(entity.same_target_zone_items) ||
      Array.isArray(entity.zone_schedule_activities) ||
      Boolean(entity.observed_zone_context) ||
      Boolean(entity.expected_zone_context);

    if (hasEmbedded) {
      setFetchedZoneContext(null);
      return;
    }

    const zoneId = String(entity.expected_zone ?? entity.target_zone_id ?? entity.observed_zone ?? "").trim();
    if (!zoneId) {
      setFetchedZoneContext(null);
      return;
    }

    const controller = new AbortController();
    void fetchZoneContext(result.project_id, zoneId, controller.signal)
      .then((ctx) => {
        if (!controller.signal.aborted) {
          setFetchedZoneContext(ctx);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFetchedZoneContext(null);
        }
      });

    return () => controller.abort();
  }, [result]);

  const suggestedTags = useMemo(() => {
    const raw = (overview?.po_lines ?? [])
      .map((r) => String(r.asset_tag ?? "").trim())
      .filter(Boolean);
    return Array.from(new Set(raw));
  }, [overview]);

  const refreshOverview = useCallback(
    async (projectId: string, seq?: number, surfaceError = false) => {
      const ovSeq = ++overviewSeqRef.current;
      if (surfaceError) {
        setErrorMsg(null);
      }
      try {
        const [ov, projList, health] = await Promise.all([
          fetchOverview(projectId),
          listProjects().catch(() => [] as ProjectSummary[]),
          fetchHealth().catch(() => null),
        ]);
        if (ovSeq !== overviewSeqRef.current) return;
        if (projectId !== activeProjectIdRef.current) return;
        if (seq !== undefined && seq !== actionSeqRef.current) return;
        setOverview(ov);
        if (projList.length > 0) {
          setProjects(projList);
        }
        if (health?.mode === "hybrid" || health?.mode === "local") {
          setBackendMode(health.mode);
        }
        onOverviewChange?.(ov);
      } catch (err) {
        if (ovSeq !== overviewSeqRef.current) return;
        if (projectId !== activeProjectIdRef.current) return;
        if (seq !== undefined && seq !== actionSeqRef.current) return;
        if (surfaceError) {
          const detail = err instanceof Error ? err.message : "Backend unavailable";
          setErrorMsg(
            `Could not load ${projectId} overview (${detail}). Verify the FastAPI server is running.`
          );
          lastFailedRetryRef.current = async () => {
            const retrySeq = ++actionSeqRef.current;
            await refreshOverview(projectId, retrySeq, true);
          };
        }
      }
    },
    [onOverviewChange]
  );

  const handleCancelCheck = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    actionSeqRef.current += 1;
    setBusy(false);
    setActiveScenarioId(null);
    toast("Verification check cancelled");
  }, []);

  const handleRunDemo = useCallback(
    async (scenarioId: string) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const prevProjectId = activeProjectIdRef.current;
      const seq = ++actionSeqRef.current;
      handoffSeqRef.current += 1;
      activeProjectIdRef.current = "PROJ-HORIZON-DC1";
      setResolvingKey(null);
      setHandoffError(null);
      if (prevProjectId !== "PROJ-HORIZON-DC1") {
        setResult(null);
        setOverview(null);
        setFetchedZoneContext(null);
      }
      setActiveProjectId("PROJ-HORIZON-DC1");
      setActiveScenarioId(scenarioId);
      setActiveTab(SCENARIO_TAB_MAP[scenarioId] ?? "equipment");
      setBusy(true);
      setErrorMsg(null);
      lastFailedRetryRef.current = async () => {
        await handleRunDemo(scenarioId);
      };
      try {
        const res = await runDemoScenario(scenarioId, controller.signal);
        if (seq !== actionSeqRef.current || controller.signal.aborted) return;
        lastFailedRetryRef.current = null;
        setResult(res);
        await refreshOverview("PROJ-HORIZON-DC1", seq, false);
      } catch (err) {
        if (isAbortError(err) || controller.signal.aborted || seq !== actionSeqRef.current) {
          if (prevProjectId !== "PROJ-HORIZON-DC1" && activeProjectIdRef.current === "PROJ-HORIZON-DC1") {
            void refreshOverview("PROJ-HORIZON-DC1", seq, false);
          }
          return;
        }
        const detail = err instanceof Error ? err.message : "Request failed";
        setErrorMsg(`Connection error (${detail}). Check that the SiteLens server is running and retry.`);
        if (prevProjectId !== "PROJ-HORIZON-DC1") {
          void refreshOverview("PROJ-HORIZON-DC1", seq, false);
        }
      } finally {
        if (seq === actionSeqRef.current) {
          setBusy(false);
        }
      }
    },
    [refreshOverview]
  );

  useEffect(() => {
    const mountOvSeq = ++overviewSeqRef.current;
    void (async () => {
      try {
        const [ov, projList, health] = await Promise.all([
          fetchOverview("PROJ-HORIZON-DC1"),
          listProjects().catch(() => [] as ProjectSummary[]),
          fetchHealth().catch(() => null),
        ]);
        if (mountOvSeq !== overviewSeqRef.current) return;
        if (activeProjectIdRef.current !== "PROJ-HORIZON-DC1") return;
        setOverview(ov);
        if (projList.length > 0) setProjects(projList);
        if (health?.mode === "hybrid" || health?.mode === "local") setBackendMode(health.mode);
        onOverviewChange?.(ov);
      } catch {
        // Surfacing handled by initial scenario or blank mode below
      }
    })();

    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.has("blank") && params.get("demo") !== "1") {
        const seq = ++actionSeqRef.current;
        void refreshOverview("PROJ-HORIZON-DC1", seq, true);
        return;
      }
      const reqScenario = params.get("scenario");
      if (reqScenario && reqScenario in SCENARIO_TAB_MAP) {
        void handleRunDemo(reqScenario);
        return;
      }
    }
    void handleRunDemo("ch4b_wrong_floor");
    // Mount-only initialization
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (externalTrigger?.scenarioId && externalTrigger.nonce !== lastTriggerNonceRef.current) {
      lastTriggerNonceRef.current = externalTrigger.nonce;
      void handleRunDemo(externalTrigger.scenarioId);
    }
  }, [externalTrigger, handleRunDemo]);

  async function handleSelectProject(nextProjectId: string) {
    abortControllerRef.current?.abort();
    const seq = ++actionSeqRef.current;
    handoffSeqRef.current += 1;
    activeProjectIdRef.current = nextProjectId;
    setActiveProjectId(nextProjectId);
    setActiveScenarioId(null);
    setResult(null);
    setFetchedZoneContext(null);
    setOverview(null);
    onOverviewChange?.(null);
    setBusy(false);
    setResolvingKey(null);
    setHandoffError(null);
    setErrorMsg(null);
    lastFailedRetryRef.current = null;
    toast(`Switched project to ${nextProjectId}`);
    await refreshOverview(nextProjectId, seq, true);
  }

  async function handleProjectImported(summary: ProjectSummary) {
    abortControllerRef.current?.abort();
    const seq = ++actionSeqRef.current;
    handoffSeqRef.current += 1;
    activeProjectIdRef.current = summary.project_id;
    setProjects((prev) => {
      const filtered = prev.filter((p) => p.project_id !== summary.project_id);
      return [...filtered, summary];
    });
    setActiveProjectId(summary.project_id);
    setActiveScenarioId(null);
    setResult(null);
    setFetchedZoneContext(null);
    setOverview(null);
    onOverviewChange?.(null);
    setBusy(false);
    setResolvingKey(null);
    setHandoffError(null);
    setErrorMsg(null);
    lastFailedRetryRef.current = null;
    toast.success(`Imported project ${summary.project_id} (${summary.po_line_count} POs)`);
    await refreshOverview(summary.project_id, seq, true);
  }

  async function runAction(fn: (signal?: AbortSignal) => Promise<SiteLensResponse>) {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const seq = ++actionSeqRef.current;
    const projectSnapshot = activeProjectId;
    handoffSeqRef.current += 1;
    setResolvingKey(null);
    setHandoffError(null);
    setActiveScenarioId(null);
    setBusy(true);
    setErrorMsg(null);
    lastFailedRetryRef.current = async () => {
      await runAction(fn);
    };
    try {
      const res = await fn(controller.signal);
      if (seq !== actionSeqRef.current || controller.signal.aborted) return;
      setResult(res);
      await refreshOverview(projectSnapshot, seq, false);
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted || seq !== actionSeqRef.current) return;
      const msg = err instanceof Error ? err.message : "Inspection request failed.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      if (seq === actionSeqRef.current) {
        setBusy(false);
      }
    }
  }

  async function handleResolveHandoff(
    handoffId: string,
    selectedEntityId: string,
    decision: "CONFIRM_ACTION" | "REJECT_FLAG" = "CONFIRM_ACTION"
  ) {
    const hSeq = ++handoffSeqRef.current;
    const projectSnapshot = activeProjectId;
    const key = `${handoffId}:${selectedEntityId}`;
    setResolvingKey(key);
    setHandoffError(null);
    setErrorMsg(null);
    lastFailedRetryRef.current = async () => {
      await handleResolveHandoff(handoffId, selectedEntityId, decision);
    };
    try {
      const res = await resolveHandoff(handoffId, selectedEntityId, decision);
      if (hSeq !== handoffSeqRef.current) return;
      lastFailedRetryRef.current = null;
      // CLICK-PATH-004: Only update the main workbench result if resolving the currently displayed handoff (or when blank)
      if (!result || result.handoff_id === handoffId) {
        setResult(res);
      }
      toast.success("Decision saved to project log");
      await refreshOverview(projectSnapshot, actionSeqRef.current, false);
    } catch (err) {
      if (hSeq !== handoffSeqRef.current) return;
      const msg = err instanceof Error ? err.message : "Could not save handoff confirmation.";
      setHandoffError(msg);
      toast.error(msg);
      if (!registryOpen) {
        setErrorMsg(msg);
      }
    } finally {
      if (hSeq === handoffSeqRef.current) {
        setResolvingKey(null);
      }
    }
  }

  async function handleCopyHash(hash: string) {
    const ok = await copyTextSafe(hash);
    if (!ok) {
      toast.error("Clipboard copy unavailable");
      return;
    }
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    setCopiedHash(true);
    toast.success("Copied SHA-256 evidence hash");
    copyTimerRef.current = setTimeout(() => setCopiedHash(false), 1800);
  }

  async function handleCopyCrewBrief(currentResult: SiteLensResponse) {
    const ok = await copyTextSafe(buildCrewBriefText(currentResult));
    if (!ok) {
      toast.error("Clipboard copy unavailable");
      return;
    }
    if (briefTimerRef.current) clearTimeout(briefTimerRef.current);
    setCopiedBrief(true);
    toast.success("Copied crew instructions");
    briefTimerRef.current = setTimeout(() => setCopiedBrief(false), 1800);
  }

  function handleExportHoldReport(currentResult: SiteLensResponse) {
    const md = buildHoldReportMarkdown(currentResult);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const prefix = currentResult.tool === "reconcile_gate_delivery" ? "sitelens-osd" : "sitelens-ncr";
    a.href = url;
    a.download = `${prefix}-${currentResult.request_id}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success("Downloaded hold report (.md)");
  }

  async function handleCopyLaunchCmd() {
    const ok = await copyTextSafe(UVICORN_LAUNCH_CMD);
    if (!ok) {
      toast.error("Clipboard copy unavailable");
      return;
    }
    if (cmdTimerRef.current) clearTimeout(cmdTimerRef.current);
    setCopiedCmd(true);
    toast.success("Copied uvicorn launch command");
    cmdTimerRef.current = setTimeout(() => setCopiedCmd(false), 1800);
  }

  const openHandoffCount = overview?.open_handoffs.length ?? 0;
  const poCount = overview?.po_lines.length ?? 0;
  const confPct = result ? Math.round(result.confidence * 100) : 0;
  const verdictTone: VerdictTone = result ? getVerdictTone(result) : "warn";
  const verdictStyles = VERDICT_BANNER_CLASSES[verdictTone];
  const crewGuidance = result ? formatCrewGuidance(result) : null;
  const modelModeLabel =
    result?.telemetry.mode === "hybrid" || (result == null && backendMode === "hybrid")
      ? "Hybrid"
      : "Local";

  const isNetworkError = errorMsg
    ? /failed to fetch|networkerror|load failed|err_connection|network request|unavailable|api connection error/i.test(
        errorMsg
      )
    : false;

  return (
    <div className="co-stock overflow-hidden min-w-0">
      <p className="sr-only" role="status" aria-live="polite">
        {busy
          ? `Checking capture against specs and drawings for ${activeProjectId}`
          : result
            ? `${formatVerdictHeadline(result.verdict)}: ${result.summary}`
            : `${activeProjectId} ready`}
      </p>

      {/* Top Instrument & KPI Control Bar */}
      <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-3 border-b border-sl-hairline bg-sl-surface px-5 py-3.5 min-w-0">
        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto min-w-0">
          <label
            htmlFor="active-project-select"
            className="text-xs font-medium text-sl-mute shrink-0"
          >
            Project
          </label>
          <select
            id="active-project-select"
            aria-label="Active project"
            value={activeProjectId}
            onChange={(e) => void handleSelectProject(e.target.value)}
            className="min-h-[44px] w-full sm:w-auto lg:max-w-[260px] xl:max-w-[320px] max-w-full truncate rounded-inner border border-sl-hairline-strong bg-sl-surface px-3 py-1.5 text-xs font-medium text-sl-ink focus-visible:outline-2 focus-visible:outline-[var(--color-focus)]"
          >
            {projects.length === 0 ? (
              <option value={activeProjectId}>{activeProjectId}</option>
            ) : (
              projects.map((p) => (
                <option key={p.project_id} value={p.project_id}>
                  {p.project_id} ({p.name}, {p.po_line_count} POs)
                </option>
              ))
            )}
          </select>

          {/* Operational KPI Strip — flat hairline dividers without pill boxes */}
          <div className="flex flex-wrap items-center gap-3 min-w-0 text-xs tabular-figures">
            <span className="border-l border-sl-hairline-strong pl-3 font-semibold text-sl-ink">
              {poCount} POs
            </span>

            {openHandoffCount > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setRegistryTab("handoffs");
                  setRegistryOpen(true);
                }}
                aria-label={`Review ${openHandoffCount} open handoffs in Registry`}
                className="border-l border-sl-hairline-strong pl-3 min-h-[44px] inline-flex items-center font-medium text-sl-hold underline underline-offset-4 hover:text-sl-ink transition-colors whitespace-nowrap"
              >
                {openHandoffCount} needs review
              </button>
            ) : (
              <span className="border-l border-sl-hairline-strong pl-3 font-semibold text-sl-ink whitespace-nowrap">
                0 pending reviews
              </span>
            )}

            <span className="border-l border-sl-hairline-strong pl-3 font-semibold text-sl-secondary whitespace-nowrap">
              {modelModeLabel === "Hybrid" ? "Cloud + Offline" : "Offline ($0)"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-[44px]"
            onClick={() => {
              setRegistryTab(openHandoffCount > 0 ? "handoffs" : "po_lines");
              setRegistryOpen(true);
            }}
          >
            <Database className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>Registry</span>
          </Button>
          <Button
            type="button"
            variant="brand"
            size="sm"
            className="min-h-[44px]"
            onClick={() => {
              setRegistryTab("import");
              setRegistryOpen(true);
            }}
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Import project</span>
          </Button>
        </div>
      </div>

      {/* Horizontal Flush Dispatch Bar (2 rows of 3 full-width readable cells — zero truncation) */}
      <div
        role="region"
        aria-label="Sample Horizon jobsite checks"
        className="border-b border-sl-hairline bg-sl-recessed min-w-0"
      >
        <div className="px-4 py-2 border-b border-sl-hairline bg-sl-surface/60 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-sl-secondary">
            Sample Horizon jobsite checks{" "}
            <span className="text-sl-mute font-normal">(switches to demo site)</span>
          </span>
          {activeProjectId !== "PROJ-HORIZON-DC1" && (
            <span className="text-sl-brand font-medium">
              Currently inspecting {activeProjectId}
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0 sm:grid-flow-row min-w-0">
          {WORKBENCH_PRESETS.map((preset) => {
            const isSelected = activeScenarioId === preset.id;
            const isCriticalPreset = preset.severity === "critical";
            return (
              <button
                key={preset.id}
                type="button"
                disabled={busy}
                aria-pressed={isSelected}
                onClick={() => void handleRunDemo(preset.id)}
                className={`flex items-center justify-between gap-2 min-w-0 min-h-[44px] px-4 py-2 border-b border-r border-sl-hairline text-xs transition-colors duration-150 disabled:opacity-55 ${
                  isSelected
                    ? isCriticalPreset
                      ? "bg-sl-surface text-sl-ink font-medium shadow-[inset_0_-2px_0_0_rgb(var(--sl-hold))]"
                      : "bg-sl-surface text-sl-ink font-medium shadow-[inset_0_-2px_0_0_rgb(var(--sl-brand))]"
                    : "bg-sl-recessed text-sl-secondary hover:bg-sl-surface hover:text-sl-ink"
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full shrink-0 ${PRESET_DOT_CLASSES[preset.severity]}`}
                  />
                  <span className="truncate">{preset.label}</span>
                </span>
                <span
                  className={`tabular-figures text-xs shrink-0 whitespace-nowrap ${PRESET_BADGE_CLASSES[preset.severity]}`}
                >
                  {preset.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 min-w-0">
        <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-sl-hairline min-w-0 bg-sl-surface flex flex-col justify-between">
          <FieldCapture
            activeProjectId={activeProjectId}
            activeTab={activeTab}
            activeScenarioId={activeScenarioId}
            hasResult={Boolean(result)}
            actionFailed={Boolean(errorMsg)}
            suggestedTags={suggestedTags}
            zoneOptions={overview?.zones.map((z) => z.zone_id) ?? []}
            zoneItems={overview?.zones ?? []}
            scheduleItems={(overview?.schedule ?? [])
              .map((s) => ({
                activity_id: String(s.activity_id ?? ""),
                title: typeof s.title === "string" ? s.title : undefined,
                zone_id: typeof s.zone_id === "string" ? s.zone_id : undefined,
              }))
              .filter((s) => Boolean(s.activity_id))}
            poOptions={Array.from(
              new Set(
                (overview?.po_lines ?? [])
                  .map((p) => String(p.po_id ?? ""))
                  .filter(Boolean)
              )
            )}
            onTabChange={setActiveTab}
            busy={busy}
            onRunDemo={(id) => void handleRunDemo(id)}
            onUploadEquipment={(f, zone) =>
              void runAction((signal) =>
                uploadEquipmentPhoto(f, zone || undefined, undefined, activeProjectId, signal)
              )
            }
            onUploadSlip={(f, po) =>
              void runAction((signal) => uploadPackingSlip(f, po || undefined, activeProjectId, signal))
            }
            onUploadAudio={(f) =>
              void runAction((signal) => uploadSiteWalkAudio(f, activeProjectId, signal))
            }
            onSubmitTranscript={(txt) =>
              void runAction((signal) => processTranscriptMemo(txt, activeProjectId, signal))
            }
            onLocateMaterial={(q) =>
              void runAction((signal) => locateMaterial(q, activeProjectId, signal))
            }
          />

          <div className="border-t border-sl-hairline bg-sl-recessed px-5 py-4 space-y-2.5 text-xs">
            <div className="font-medium text-sl-ink">
              Safety &amp; privacy checks
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
              <div>
                <dt className="text-sl-mute">Safety stop</dt>
                <dd className="font-semibold text-sl-ink tabular-figures">Asks human &lt; 78%</dd>
              </div>
              <div>
                <dt className="text-sl-mute">Rooms &amp; yards</dt>
                <dd className="font-semibold text-sl-ink tabular-figures">
                  {overview?.zones.length ?? 0} zones
                </dd>
              </div>
              <div>
                <dt className="text-sl-mute">Privacy shield</dt>
                <dd className="font-semibold text-sl-ink">Faces &amp; names hidden</dd>
              </div>
              <div>
                <dt className="text-sl-mute">Proof log</dt>
                <dd className="font-semibold text-sl-ink">Tamper-proof</dd>
              </div>
            </dl>
          </div>
        </aside>

        <div className="lg:col-span-8 min-w-0 divide-y divide-sl-hairline bg-sl-surface">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-inner border border-sl-hold/40 bg-sl-hold-tint p-4 m-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="text-sm font-bold text-sl-ink">
                    {isNetworkError
                      ? "Can’t reach the SiteLens check service right now"
                      : "Could not complete this check"}
                  </div>
                  <p className="text-xs text-sl-secondary leading-relaxed break-words">
                    {isNetworkError
                      ? "Make sure the SiteLens app server is running locally (.\run.ps1), then click Retry check."
                      : errorMsg}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-[44px]"
                    onClick={() => setErrorMsg(null)}
                  >
                    Dismiss
                  </Button>
                  {lastFailedRetryRef.current && (
                    <Button
                      variant="brand"
                      size="sm"
                      className="min-h-[44px]"
                      onClick={() => {
                        setErrorMsg(null);
                        const retryFn = lastFailedRetryRef.current;
                        if (retryFn) void retryFn();
                      }}
                    >
                      <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      Retry check
                    </Button>
                  )}
                </div>
              </div>

              {isNetworkError && (
                <details className="rounded-inner border border-sl-hairline-strong bg-sl-surface p-3 text-xs">
                  <summary className="cursor-pointer font-medium text-sl-ink min-h-[28px] flex items-center">
                    Developer setup details
                  </summary>
                  <div className="mt-2.5 space-y-2">
                    <p className="text-sl-secondary break-words">{errorMsg}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-inner bg-sl-cmd px-3.5 py-2.5 text-xs text-white">
                      <div className="flex items-center gap-2 min-w-0 font-mono">
                        <Terminal className="w-3.5 h-3.5 text-sl-brand-bright shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <code className="truncate">{UVICORN_LAUNCH_CMD}</code>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopyLaunchCmd()}
                        className="min-h-[44px] inline-flex items-center gap-1.5 rounded-stock border border-sl-cmd-border bg-sl-cmd-surface px-3 py-1 text-xs font-medium text-white hover:border-sl-brand-bright whitespace-nowrap transition-colors duration-150 shrink-0"
                      >
                        {copiedCmd ? (
                          <>
                            <Check className="w-3 h-3 text-sl-brand-bright" strokeWidth={1.75} aria-hidden="true" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                            Copy command
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </details>
              )}
            </div>
          )}

          {busy && <LoadingState onCancel={handleCancelCheck} />}

          {!busy && !result && (
            <div className="p-6 sm:p-8 space-y-4">
              <div className="space-y-1.5">
                <h2 className="text-base font-bold text-sl-ink">
                  {activeProjectId} ready for inspection
                </h2>
                <p className="text-sm text-sl-secondary leading-relaxed max-w-[60ch]">
                  Upload a nameplate photo, gate packing slip, site-walk memo, or locate an
                  indexed asset tag on the left. Open{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setRegistryTab("po_lines");
                      setRegistryOpen(true);
                    }}
                    className="min-h-[44px] inline-flex items-center py-0.5 underline underline-offset-4 text-sl-ink font-semibold hover:text-sl-brand"
                  >
                    Registry ({poCount} PO lines)
                  </button>{" "}
                  to inspect drawings, warehouse bins, and audit hashes.
                </p>
              </div>

              {suggestedTags.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs font-medium text-sl-mute">Quick locate:</span>
                  {suggestedTags.slice(0, 5).map((tag) => (
                    <Button
                      key={tag}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-[44px] tabular-figures"
                      onClick={() => {
                        setActiveTab("warehouse");
                        void runAction((signal) => locateMaterial(tag, activeProjectId, signal));
                      }}
                    >
                      {tag}
                    </Button>
                  ))}
                </div>
              )}

              {overview && overview.zones.length > 0 && (
                <SiteSpatialStage projectId={activeProjectId} overview={overview} result={null} />
              )}
            </div>
          )}

          {!busy && result && (
            <motion.div
              key={result.request_id}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
              className="divide-y divide-sl-hairline min-w-0"
            >
              {/* Crew-First Verdict Header */}
              <div className={`p-5 space-y-4 ${verdictStyles.container}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {verdictTone === "ok" ? (
                      <CheckCircle2
                        className="w-5 h-5 text-sl-brand shrink-0 mt-0.5"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    ) : verdictTone === "warn" ? (
                      <HelpCircle
                        className="w-5 h-5 text-sl-ink shrink-0 mt-0.5"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertOctagon
                        className="w-5 h-5 text-sl-hold shrink-0 mt-0.5"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    )}
                    <h2
                      className={`text-base sm:text-lg font-semibold break-words ${verdictStyles.headline}`}
                    >
                      {formatVerdictHeadline(result.verdict)}
                    </h2>
                  </div>

                  <HintTooltip label="Verdicts below 78% confidence escalate automatically to human review">
                    <div
                      tabIndex={0}
                      role="note"
                      aria-label={`Confidence ${confPct}%, 78% automated hold threshold`}
                      className="flex flex-col items-end gap-1 shrink-0 cursor-help text-left rounded-inner px-2 py-1 -mx-2 -my-1 whitespace-nowrap"
                    >
                      <div className="flex items-center gap-2.5 tabular-figures text-xs">
                        <span className="text-sl-ink font-medium">
                          Confidence {confPct}%
                        </span>
                        <div
                          className="relative w-24 sm:w-28 h-2.5 rounded-inner bg-sl-surface border border-sl-hairline-strong"
                          aria-hidden="true"
                        >
                          <div className="w-full h-full overflow-hidden rounded-inner">
                            <div
                              style={{ transform: `scaleX(${Math.max(0, Math.min(1, confPct / 100))})` }}
                              className={`h-full w-full origin-left transition-transform duration-300 [transition-timing-function:var(--ease-out)] ${verdictStyles.meterFill}`}
                            />
                          </div>
                          {/* 78% automated-hold gate marker */}
                          <span
                            style={{ left: "78%" }}
                            className="absolute -top-0.5 -bottom-0.5 w-[2px] -translate-x-1/2 bg-sl-ink"
                          />
                        </div>
                      </div>
                      <span className="text-xs text-sl-mute tabular-figures">
                        78% threshold
                      </span>
                    </div>
                  </HintTooltip>
                </div>

                <p className="text-sm text-sl-ink leading-relaxed max-w-[68ch]">{result.summary}</p>

                {/* Crew "What to do next" Card */}
                {crewGuidance && (
                  <div className="rounded-inner border border-sl-hairline-strong bg-sl-surface p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-sl-ink">
                        What to do next
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {verdictTone !== "ok" && (
                          <button
                            type="button"
                            onClick={() => handleExportHoldReport(result)}
                            className="min-h-[44px] px-3.5 py-1.5 co-btn-card inline-flex items-center gap-1.5 text-xs font-medium text-sl-ink whitespace-nowrap"
                          >
                            <FileDown className="w-3.5 h-3.5 text-sl-hold" strokeWidth={1.75} aria-hidden="true" />
                            <span>Export NCR hold (.md)</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleCopyCrewBrief(result)}
                          className="min-h-[44px] px-3.5 py-1.5 co-btn-card inline-flex items-center gap-1.5 text-xs font-medium text-sl-ink whitespace-nowrap"
                        >
                          {copiedBrief ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-sl-brand" strokeWidth={2} aria-hidden="true" />
                              <span>Copied instructions</span>
                            </>
                          ) : (
                            <>
                              <ClipboardCopy className="w-3.5 h-3.5 text-sl-brand" strokeWidth={1.75} aria-hidden="true" />
                              <span>Copy crew instructions</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="space-y-0.5">
                        <dt className="text-sl-mute font-medium">Who</dt>
                        <dd className="font-semibold text-sl-ink leading-snug">{crewGuidance.who}</dd>
                      </div>
                      <div className="space-y-0.5">
                        <dt className="text-sl-mute font-medium">When</dt>
                        <dd className="font-semibold text-sl-ink leading-snug">{crewGuidance.when}</dd>
                      </div>
                      <div className="space-y-0.5 sm:col-span-1">
                        <dt className="text-sl-mute font-medium">Action</dt>
                        <dd className="font-semibold text-sl-ink leading-snug">{crewGuidance.action}</dd>
                      </div>
                    </dl>
                  </div>
                )}

                {/* Privacy Status & Collapsible Audit Receipt Strip */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-sl-secondary">
                  <span className="inline-flex items-center gap-1.5 font-medium text-sl-ink">
                    <ShieldCheck className="w-3.5 h-3.5 text-sl-brand shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    Worker faces &amp; names hidden ({result.privacy_audit.faces_blurred} faces blurred)
                  </span>

                  <button
                    type="button"
                    aria-expanded={auditDetailsOpen}
                    onClick={() => setAuditDetailsOpen((prev) => !prev)}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1 co-btn-card text-xs font-medium text-sl-ink whitespace-nowrap"
                  >
                    <span>Audit receipt &amp; technical details</span>
                    {auditDetailsOpen ? (
                      <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    )}
                  </button>
                </div>

                {auditDetailsOpen && (
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2.5 border-t border-sl-hairline text-xs text-sl-secondary tabular-figures">
                    <span className="font-semibold text-sl-ink">{result.verdict}</span>
                    <span>Latency {result.telemetry.latency_ms} ms</span>
                    <span>Cost ${result.telemetry.estimated_cost_usd.toFixed(5)}</span>
                    <span className="text-sl-mute">{result.telemetry.models_used.join(" + ")}</span>
                    <HintTooltip label="Copy full SHA-256 verification digest">
                      <button
                        type="button"
                        onClick={() => void handleCopyHash(result.evidence_hash)}
                        className="min-h-[44px] px-3 py-1 co-btn-card inline-flex items-center gap-1.5 text-xs font-medium text-sl-ink whitespace-nowrap"
                      >
                        {copiedHash ? (
                          <>
                            <Check className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                            Copied hash
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                            {result.evidence_hash.slice(0, 18)}…
                          </>
                        )}
                      </button>
                    </HintTooltip>
                  </div>
                )}
              </div>

              <SiteSpatialStage projectId={activeProjectId} overview={overview} result={result} />

              <ZoneContextCard result={result} fetchedZoneContext={fetchedZoneContext} />

              <DeliveryDiffTable result={result} />

              <SiteWalkLedger
                result={result}
                resolvingKey={resolvingKey}
                busy={busy}
                onResolveHandoff={(hid, eid, dec) => void handleResolveHandoff(hid, eid, dec)}
              />
            </motion.div>
          )}
        </div>
      </div>

      {!busy && result && (
        <div className="border-t border-sl-hairline divide-y divide-sl-hairline bg-sl-surface min-w-0">
          <section
            aria-label="Verified citations and recommended actions"
            className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-sl-hairline min-w-0"
          >
            <div className="p-5 space-y-3 min-w-0">
              <h2 className="flex items-center gap-2 text-sm font-medium text-sl-ink">
                <FileText className="w-4 h-4 text-sl-brand shrink-0" strokeWidth={1.5} aria-hidden="true" />
                Authoritative Sources Cited
              </h2>
              {result.citations.length === 0 ? (
                <p className="text-xs text-sl-mute">No external source citations recorded.</p>
              ) : (
                <ul className="divide-y divide-sl-hairline border-t border-b border-sl-hairline text-xs">
                  {result.citations.map((c, idx) => (
                    <li key={`${c.source_type}-${c.doc_id}-${idx}`} className="py-2.5 min-w-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-medium text-sl-ink break-all tabular-figures">{c.doc_id}</span>
                        <span className="rounded-stock border border-sl-hairline bg-sl-recessed px-2 py-0.5 text-xs text-sl-secondary font-medium">
                          {formatSourceLabel(c.source_type)}
                        </span>
                      </div>
                      <div className="text-xs text-sl-secondary mt-1 break-all leading-relaxed tabular-figures">
                        {c.ref}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="p-5 space-y-3 min-w-0">
              <h2 className="text-sm font-medium text-sl-ink">Recommended Field Actions</h2>
              {result.recommended_actions.length === 0 ? (
                <p className="text-xs text-sl-mute">No pending actions required.</p>
              ) : (
                <ul className="divide-y divide-sl-hairline border-t border-b border-sl-hairline text-xs">
                  {result.recommended_actions.map((a, idx) => {
                    const isClear = a.action.startsWith("CLEAR_") || a.action.startsWith("APPROVE_");
                    const isHold =
                      a.action.startsWith("HOLD_") ||
                      a.action.startsWith("ISSUE_") ||
                      a.action.startsWith("QUARANTINE") ||
                      a.action.startsWith("SUBMIT_OSD") ||
                      a.action.startsWith("NOTIFY_") ||
                      a.action.startsWith("FLAG_");
                    return (
                      <li key={`${a.action}-${a.target}-${idx}`} className="py-2.5 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-sl-ink break-words">
                            {formatActionHeadline(a.action)}
                          </span>
                          <span
                            className={`text-xs font-medium whitespace-nowrap px-2.5 py-0.5 rounded-stock ${
                              isHold
                                ? "bg-sl-hold-tint text-sl-hold border border-sl-hold/40"
                                : isClear
                                  ? "bg-sl-cmd text-white"
                                  : "bg-sl-recessed text-sl-ink border border-sl-hairline-strong"
                            }`}
                          >
                            {isHold
                              ? a.requires_approval
                                ? "Hold · PM sign-off"
                                : "Immediate hold"
                              : a.requires_approval
                                ? "Human sign-off"
                                : isClear
                                  ? "Cleared"
                                  : "Action queued"}
                          </span>
                        </div>
                        {a.target && (
                          <div className="text-xs text-sl-mute mt-0.5 break-all tabular-figures">
                            Target: {a.target}
                          </div>
                        )}
                        {a.detail && (
                          <div className="text-sl-secondary mt-1 leading-relaxed">{a.detail}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>

          <McpInspectorDrawer result={result} />
        </div>
      )}

      <ProjectRegistryDialog
        open={registryOpen}
        initialTab={registryTab}
        onClose={() => {
          setRegistryOpen(false);
          setHandoffError(null);
        }}
        overview={overview}
        busy={busy}
        resolvingKey={resolvingKey}
        handoffError={handoffError}
        onResolveHandoff={(hid, eid, dec) => void handleResolveHandoff(hid, eid, dec)}
        onProjectImported={handleProjectImported}
      />
    </div>
  );
}
