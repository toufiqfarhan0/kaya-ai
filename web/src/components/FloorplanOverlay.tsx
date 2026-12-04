"use client";

import React, { useState } from "react";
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
    ring: "border-sl-brand",
    bg: "bg-sl-brand",
    tag: "border-sl-brand bg-sl-surface text-sl-brand",
    dot: "bg-sl-brand",
    tagText: "FOUND HERE",
  },
  safe: {
    ring: "border-sl-ink",
    bg: "bg-sl-ink",
    tag: "border-sl-ink bg-sl-recessed text-sl-ink",
    dot: "bg-sl-ink",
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
          className={`relative w-1.5 h-1.5 rounded-none ${styles.bg} ring-2 ring-sl-surface`}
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
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-none border text-xs font-semibold leading-none whitespace-nowrap tabular-figures ${styles.tag}`}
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
  onInspect,
}: {
  label: string;
  zoneId: string;
  coords: Coords;
  tone: "danger" | "safe" | "target";
  onInspect: (item: SheetInspection) => void;
}) {
  const filename = coords.svg_file.split("/").pop() ?? "M-401.svg";
  const styles = TONE_STYLES[tone];
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="border border-sl-hairline-strong bg-sl-surface rounded-none overflow-hidden min-w-0 flex flex-col h-full">
      <div className="px-3 py-2.5 border-b border-sl-hairline bg-sl-recessed text-xs flex items-center justify-between gap-2 min-w-0">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2 min-w-0">
            <span
              aria-hidden="true"
