"use client";

import React, { useEffect, useState } from "react";
import { motion } from "motion/react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Crosshair,
  Maximize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { API_BASE } from "@/lib/api";
import { Dialog } from "@/components/ui/dialog";
import { HintTooltip } from "@/components/ui/tooltip";
import type { SiteLensResponse } from "@/lib/types";

interface Coords {
  sheet: string;
  grid: string;
  svg_file: string;
  x: number;
  y: number;
}

interface SheetInspection {
  label: string;
  zoneId: string;
  coords: Coords;
  tone: "danger" | "safe" | "target";
}

interface Props {
  result: SiteLensResponse;
  compactLayout?: boolean;
}

const TONE_STYLES: Record<
  "danger" | "safe" | "target",
  {
    ring: string;
    bg: string;
    tag: string;
    dot: string;
    tagText: string;
  }
> = {
  danger: {
    ring: "border-sl-hold",
    bg: "bg-sl-hold",
    tag: "border-sl-hold bg-sl-surface text-sl-hold",
    dot: "bg-sl-hold",
    tagText: "FOUND HERE",
  },
  safe: {
    ring: "border-sl-brand",
    bg: "bg-sl-brand",
    tag: "border-sl-brand bg-sl-brand-tint text-sl-brand",
    dot: "bg-sl-brand",
    tagText: "VERIFIED",
  },
  target: {
    ring: "border-sl-ink",
    bg: "bg-sl-ink",
    tag: "border-sl-ink bg-sl-surface text-sl-ink",
    dot: "bg-sl-ink",
    tagText: "SPECIFIED SPOT",
  },
};

function asCoords(val: unknown): Coords | null {
  if (!val || typeof val !== "object") return null;
  const obj = val as Record<string, unknown>;
  if (typeof obj.sheet !== "string" || typeof obj.svg_file !== "string") return null;
  return {
    sheet: obj.sheet,
    grid: String(obj.grid ?? "?"),
    svg_file: obj.svg_file,
    x: Number(obj.x ?? 400),
    y: Number(obj.y ?? 225),
  };
}

function DraftedReticle({
  coords,
  tone,
}: {
  coords: Coords;
  tone: "danger" | "safe" | "target";
}) {
  const rawX = (coords.x / 800) * 100;
  const rawY = (coords.y / 450) * 100;
  const leftPct = `${Math.max(12, Math.min(88, rawX))}%`;
  const topPct = `${Math.max(14, Math.min(84, rawY))}%`;
  const placeLabelAbove = rawY > 56;
  const styles = TONE_STYLES[tone];

  return (
    <motion.div
      initial={{ opacity: 0, scale: 1.08 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
      style={{ left: leftPct, top: topPct }}
      className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none select-none"
    >
      {/* Precision CAD crosshair centered on equipment pad coordinate */}
      <div className="relative flex items-center justify-center w-7 h-7">
        <span
          aria-hidden="true"
          className={`absolute inset-0 rounded-full border ${styles.ring} opacity-90`}
        />
        <span
          aria-hidden="true"
          className={`absolute w-9 h-[1px] ${styles.bg} opacity-55`}
        />
        <span
          aria-hidden="true"
          className={`absolute h-9 w-[1px] ${styles.bg} opacity-55`}
        />
        <span
          aria-hidden="true"
          className={`relative w-2 h-2 rounded-full ${styles.bg} ring-2 ring-sl-surface`}
        />
      </div>

      {/* Offset callout flag with leader stem so the center pad text remains legible */}
      <div
        className={`absolute left-1/2 -translate-x-1/2 flex flex-col items-center ${
          placeLabelAbove ? "bottom-full mb-0.5 flex-col-reverse" : "top-full mt-0.5"
        }`}
      >
        <span aria-hidden="true" className={`w-[1px] h-2 ${styles.bg} opacity-80`} />
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-stock border text-xs font-medium leading-none whitespace-nowrap tabular-figures ${styles.tag}`}
        >
          {styles.tagText}
        </span>
      </div>
    </motion.div>
  );
}

function SheetPinCard({
  label,
  zoneId,
  coords,
  tone,
  requestId,
  onInspect,
}: {
  label: string;
  zoneId: string;
  coords: Coords;
  tone: "danger" | "safe" | "target";
  requestId?: string;
  onInspect: (item: SheetInspection) => void;
}) {
  const filename = coords.svg_file.split("/").pop() ?? "M-401.svg";
  const styles = TONE_STYLES[tone];
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [filename, zoneId, requestId]);

  return (
    <div className="border border-sl-hairline-strong bg-sl-surface rounded-inner overflow-hidden min-w-0 flex flex-col h-full">
      <div className="px-3.5 py-2.5 border-b border-sl-hairline bg-sl-recessed text-xs flex items-center justify-between gap-2 min-w-0">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2 min-w-0">
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full shrink-0 ${styles.dot}`}
            />
            <span className="font-medium text-sl-ink truncate">{label}</span>
            <span className="rounded-stock bg-sl-surface border border-sl-hairline px-2 py-0.5 text-xs font-medium text-sl-ink tabular-figures shrink-0">
              {coords.sheet}
            </span>
          </div>
          <div
            className="text-xs tabular-figures text-sl-secondary truncate"
            title={`${zoneId} / Grid ${coords.grid} / (${Math.round(coords.x)}, ${Math.round(coords.y)})`}
          >
            {zoneId} / Grid {coords.grid} ({Math.round(coords.x)}, {Math.round(coords.y)})
          </div>
        </div>
        <HintTooltip label={`Inspect full Sheet ${coords.sheet} at Grid ${coords.grid}`}>
          <button
            type="button"
            onClick={() => onInspect({ label, zoneId, coords, tone })}
            aria-label={`Inspect ${coords.sheet} full drawing`}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 co-btn-card text-xs font-medium text-sl-ink whitespace-nowrap shrink-0"
          >
            <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Zoom</span>
          </button>
        </HintTooltip>
      </div>

      <div className="relative flex-1 w-full aspect-[16/9] sl-blueprint-plate">
        {/* CAD Viewport Corner Ticks */}
        <span aria-hidden="true" className="pointer-events-none absolute top-2 left-2 w-2.5 h-2.5 border-t border-l border-sl-ink/30" />
        <span aria-hidden="true" className="pointer-events-none absolute top-2 right-2 w-2.5 h-2.5 border-t border-r border-sl-ink/30" />
        <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-2 w-2.5 h-2.5 border-b border-l border-sl-ink/30" />
        <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 w-2.5 h-2.5 border-b border-r border-sl-ink/30" />

        {imgFailed ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-xs text-sl-secondary">
            <span>Sheet {coords.sheet} unavailable</span>
            <span className="text-sl-mute tabular-figures mt-1">
              {zoneId} Grid {coords.grid}
            </span>
          </div>
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`${API_BASE}/api/v1/floorplans/${filename}`}
              alt={`Architectural sheet ${coords.sheet} for ${zoneId} ${styles.tagText} at Grid ${coords.grid}`}
              width={800}
              height={450}
              onError={() => setImgFailed(true)}
              className="w-full h-full object-contain block"
            />
          </>
        )}
        <DraftedReticle coords={coords} tone={tone} />
      </div>
    </div>
  );
}

export function FloorplanOverlay({ result, compactLayout = false }: Props) {
  const [expandedSheet, setExpandedSheet] = useState<SheetInspection | null>(null);
  const [zoomScale, setZoomScale] = useState(1);
  const [inspectImgFailed, setInspectImgFailed] = useState(false);

  if (result.tool !== "verify_site_equipment" && result.tool !== "locate_material") {
    return null;
  }

  const entity = result.matched_entities[0];
  if (!entity) return null;

  const observedZone = String(entity.observed_zone ?? entity.storage_zone_id ?? "");
  const expectedZone = String(entity.expected_zone ?? entity.target_zone_id ?? "");
  const obsCoords = asCoords(entity.observed_coords);
  const expCoords = asCoords(entity.expected_coords);
  const storageCoords = asCoords(entity.storage_coords);
  const targetCoords = asCoords(entity.target_coords);

  const isWrongFloor = result.verdict === "WRONG_LOCATION_CRITICAL";
  const locationRisk = result.discrepancies.find((d) => d.estimated_rework_risk)?.estimated_rework_risk;

  function openInspection(item: SheetInspection) {
    setZoomScale(1);
    setInspectImgFailed(false);
    setExpandedSheet(item);
  }

  const inspectDialog = (
    <Dialog
      open={Boolean(expandedSheet)}
      onClose={() => {
        setExpandedSheet(null);
        setZoomScale(1);
        setInspectImgFailed(false);
      }}
      title={
        expandedSheet
          ? `${expandedSheet.label} — Sheet ${expandedSheet.coords.sheet}`
          : "Architectural Sheet"
      }
      subtitle={
        expandedSheet
          ? `${expandedSheet.zoneId} / Grid ${expandedSheet.coords.grid} / (${Math.round(expandedSheet.coords.x)}, ${Math.round(expandedSheet.coords.y)})`
          : undefined
      }
      className="max-w-4xl"
    >
      {expandedSheet && (
        <div className="space-y-3">
          {/* Interactive CAD Zoom Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border border-sl-hairline-strong bg-sl-recessed px-3 py-2">
            <div className="flex items-center gap-2 text-xs text-sl-secondary tabular-figures">
              <Crosshair className="w-3.5 h-3.5 text-sl-ink shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span>
                Sheet <strong className="text-sl-ink">{expandedSheet.coords.sheet}</strong> / Grid{" "}
                <strong className="text-sl-ink">{expandedSheet.coords.grid}</strong>
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Zoom out drawing"
                disabled={zoomScale <= 1}
                onClick={() => setZoomScale((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                className="inline-flex h-11 w-11 items-center justify-center co-btn-card text-sl-ink disabled:opacity-40"
              >
                <ZoomOut className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
              <span className="min-w-[48px] text-center text-xs font-medium text-sl-ink tabular-figures">
                {Math.round(zoomScale * 100)}%
              </span>
              <button
                type="button"
                aria-label="Zoom in drawing"
                disabled={zoomScale >= 2.5}
                onClick={() => setZoomScale((z) => Math.min(2.5, Number((z + 0.5).toFixed(1))))}
                className="inline-flex h-11 w-11 items-center justify-center co-btn-card text-sl-ink disabled:opacity-40"
              >
                <ZoomIn className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
              {zoomScale > 1 && (
                <button
                  type="button"
                  aria-label="Reset zoom"
                  onClick={() => setZoomScale(1)}
                  className="inline-flex h-11 items-center gap-1 px-3 co-btn-card text-xs text-sl-secondary whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="max-h-[58vh] overflow-auto border border-sl-hairline-strong sl-blueprint-plate">
            <div
              style={{ width: `${zoomScale * 100}%` }}
              className="relative aspect-[16/9]"
            >
              {inspectImgFailed ? (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-xs text-sl-secondary">
                  <span>Full Sheet {expandedSheet.coords.sheet} unavailable</span>
                  <span className="text-sl-mute tabular-figures mt-1">
                    {expandedSheet.zoneId} Grid {expandedSheet.coords.grid}
                  </span>
                </div>
              ) : (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`${API_BASE}/api/v1/floorplans/${expandedSheet.coords.svg_file.split("/").pop() ?? "M-401.svg"}`}
                    alt={`Full architectural sheet ${expandedSheet.coords.sheet} at Grid ${expandedSheet.coords.grid}`}
                    width={800}
                    height={450}
                    onError={() => setInspectImgFailed(true)}
                    className="w-full h-full object-contain block"
                  />
                </>
              )}
              <DraftedReticle coords={expandedSheet.coords} tone={expandedSheet.tone} />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-sl-secondary tabular-figures">
            <span>
              Zone: <strong className="font-semibold text-sl-ink">{expandedSheet.zoneId}</strong>
            </span>
            <span>
              Grid <strong className="font-semibold text-sl-ink">{expandedSheet.coords.grid}</strong> / Sheet{" "}
              <strong className="font-semibold text-sl-ink">{expandedSheet.coords.sheet}</strong> / XY ({Math.round(expandedSheet.coords.x)}, {Math.round(expandedSheet.coords.y)})
            </span>
          </div>
        </div>
      )}
    </Dialog>
  );

  if (obsCoords && expCoords && isWrongFloor) {
    return (
      <section aria-label="Blueprint floor comparison" className="p-4 sm:p-5 space-y-3.5 min-w-0 bg-sl-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-sl-hold shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="text-sm font-medium text-sl-ink text-balance">
              Spatial Mismatch {"\u2014"} Hold Rigging Before Bolting
            </h2>
          </div>

          {/* Side-by-side Comparison Connector */}
          <div className="inline-flex flex-wrap items-center gap-1.5 rounded-stock border border-sl-hairline bg-sl-recessed px-3 py-1 text-xs tabular-figures shrink-0">
            <span className="text-sl-hold font-medium">
              {observedZone} ({obsCoords.sheet})
            </span>
            <ArrowRight className="w-3 h-3 text-sl-hold shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="font-medium text-sl-ink">
              {expectedZone} ({expCoords.sheet})
            </span>
          </div>
        </div>

        <div className={compactLayout ? "grid grid-cols-1 gap-3 min-w-0 items-stretch" : "grid grid-cols-1 md:grid-cols-2 gap-3.5 min-w-0 items-stretch"}>
          <SheetPinCard
            key={`${result.request_id}-obs-${observedZone}-${obsCoords.svg_file}`}
            label="Observed on Site"
            zoneId={observedZone}
            coords={obsCoords}
            tone="danger"
            requestId={result.request_id}
            onInspect={openInspection}
          />
          <SheetPinCard
            key={`${result.request_id}-exp-${expectedZone}-${expCoords.svg_file}`}
            label="Specified on Drawing"
            zoneId={expectedZone}
            coords={expCoords}
            tone="target"
            requestId={result.request_id}
            onInspect={openInspection}
          />
        </div>

        {locationRisk && (
          <div className="rounded-inner border border-sl-hold/30 bg-sl-hold-tint px-3.5 py-2.5 text-xs text-sl-secondary flex flex-wrap items-baseline justify-between gap-2">
            <span>
              <strong className="font-semibold text-sl-ink">Rework prevented:</strong> {locationRisk}
            </span>
            <span className="text-xs tabular-figures text-sl-mute">
              {String(entity.asset_tag ?? "")} / {String(entity.po_id ?? "")}
            </span>
          </div>
        )}

        {inspectDialog}
      </section>
    );
  }

  if (
    result.tool === "locate_material" &&
    storageCoords &&
    targetCoords &&
    String(entity.storage_zone_id ?? "") !== String(entity.target_zone_id ?? "")
  ) {
    const stageZone = String(entity.storage_zone_id ?? "");
    const tgtZone = String(entity.target_zone_id ?? "");
    return (
      <section aria-label="Blueprint zone confirmation" className="p-4 sm:p-5 space-y-3 min-w-0 bg-sl-surface">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-sl-ink shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="text-sm font-bold text-sl-ink">
              {result.verdict === "AMBIGUOUS_HANDOFF"
                ? "Matched Staging Zone \u2014 Confirm Item Below"
                : "Staging Rack & Install Zone Verified"}
            </h2>
          </div>
          {entity.rack_or_bay ? (
            <span className="border border-sl-ink bg-sl-recessed px-2 py-0.5 tabular-figures text-xs text-sl-ink font-semibold">
              Rack {String(entity.rack_or_bay)}
            </span>
          ) : null}
        </div>

        <div className={compactLayout ? "grid grid-cols-1 gap-3 min-w-0 items-stretch" : "grid grid-cols-1 md:grid-cols-2 gap-3.5 min-w-0 items-stretch"}>
          <SheetPinCard
            key={`${result.request_id}-stage-${stageZone}-${storageCoords.svg_file}`}
            label="Staged Location"
            zoneId={stageZone}
            coords={storageCoords}
            tone="safe"
            requestId={result.request_id}
            onInspect={openInspection}
          />
          <SheetPinCard
            key={`${result.request_id}-target-${tgtZone}-${targetCoords.svg_file}`}
            label="Target Install Zone"
            zoneId={tgtZone}
            coords={targetCoords}
            tone="target"
            requestId={result.request_id}
            onInspect={openInspection}
          />
        </div>

        {inspectDialog}
      </section>
    );
  }

  const singleCoords = expCoords || obsCoords || storageCoords || targetCoords;
  const isPendingTargetOnly = result.tool === "locate_material" && !storageCoords && Boolean(targetCoords);
  const singleZone = isPendingTargetOnly
    ? String(entity.target_zone_id ?? expectedZone ?? "")
    : expectedZone || observedZone || String(entity.storage_zone_id ?? "");

  if (!singleCoords) return null;

  const singleHeading =
    result.tool === "locate_material"
      ? result.verdict === "AMBIGUOUS_HANDOFF"
        ? "Matched Staging Zone \u2014 Confirm Item Below"
        : isPendingTargetOnly
          ? "Target Install Zone (Pending Delivery)"
          : "Staging Rack & Install Zone Verified"
      : "Drawing Placement Verified";

  const singleCardLabel =
    result.tool === "locate_material"
      ? isPendingTargetOnly
        ? "Target Install Zone"
        : "Staged Location"
      : "Verified Install Zone";

  return (
    <section aria-label="Blueprint zone confirmation" className="p-4 sm:p-5 space-y-3 min-w-0 bg-sl-surface">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CheckCircle2 className="w-4 h-4 text-sl-ink shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <h2 className="text-sm font-bold text-sl-ink">{singleHeading}</h2>
        </div>
        {entity.rack_or_bay ? (
          <span className="border border-sl-ink bg-sl-recessed px-2 py-0.5 tabular-figures text-xs text-sl-ink font-semibold">
            Rack {String(entity.rack_or_bay)}
          </span>
        ) : null}
      </div>

      <SheetPinCard
        key={`${result.request_id}-single-${singleZone}-${singleCoords.svg_file}`}
        label={singleCardLabel}
        zoneId={singleZone}
        coords={singleCoords}
        tone={isPendingTargetOnly ? "target" : "safe"}
        requestId={result.request_id}
        onInspect={openInspection}
      />

      {inspectDialog}
    </section>
  );
}
