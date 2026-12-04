"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Copy, PackageX } from "lucide-react";
import { toast } from "sonner";
import type { SiteLensResponse } from "@/lib/types";

interface Props {
  result: SiteLensResponse;
}

async function copyTextSafe(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for HTTP/permission-restricted contexts
    }
  }
  if (typeof document !== "undefined") {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

export function DeliveryDiffTable({ result }: Props) {
  const [copied, setCopied] = useState(false);
  const [copyErr, setCopyErr] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setCopied(false);
    setCopyErr(false);
  }, [result.request_id]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  if (result.tool !== "reconcile_gate_delivery" || result.matched_entities.length === 0) {
    return null;
  }

  const poId = String(result.matched_entities[0]?.po_id ?? "");
  const shortRows = result.matched_entities.filter((r) => Number(r.variance ?? 0) < 0);

  async function handleCopyOsdNotice() {
    const lines = result.matched_entities
      .filter((r) => Number(r.variance ?? 0) !== 0)
      .map(
        (r) =>
          `- ${String(r.asset_tag ?? r.sku ?? "Item")} (Line ${String(r.po_line ?? "?")}): expected ${String(r.remaining_open_qty ?? r.ordered_qty ?? 0)}, delivered ${String(r.delivered_qty ?? 0)} (variance ${String(r.variance ?? 0)})`
      );
    const body = [
      `SiteLens OS&D Gate Hold Notice — ${poId}`,
      `Verdict: ${result.verdict}`,
      result.summary,
      lines.length > 0 ? "Variance lines:\n" + lines.join("\n") : "",
      `Evidence Hash: ${result.evidence_hash}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const ok = await copyTextSafe(body);
    if (timerRef.current) clearTimeout(timerRef.current);
    if (ok) {
      setCopyErr(false);
      setCopied(true);
      toast.success("Copied OS&D hold notice to clipboard");
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    } else {
      setCopyErr(true);
      toast.error("Clipboard copy unavailable in this context");
      timerRef.current = setTimeout(() => setCopyErr(false), 2200);
    }
  }

  return (
    <section aria-label="Gate delivery packing slip reconciliation" className="p-4 sm:p-5 space-y-3.5 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2.5 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            aria-hidden="true"
            className={`w-7 h-7 rounded-none flex items-center justify-center shrink-0 border ${
              shortRows.length > 0
                ? "bg-sl-brand-tint border-sl-brand text-sl-brand"
                : "bg-sl-recessed border-sl-ink text-sl-ink"
            }`}
          >
            <PackageX className="w-4 h-4" strokeWidth={1.75} />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-sl-ink">
              Gate Packing Slip vs. Open Purchase Order
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {poId && (
            <span className="tabular-figures text-xs px-2 py-1 rounded-none border border-sl-hairline-strong bg-sl-recessed text-sl-ink font-semibold">
              {poId}
            </span>
          )}
          {shortRows.length > 0 && (
            <button
              type="button"
              onClick={() => void handleCopyOsdNotice()}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-none border border-sl-ink bg-sl-surface hover:bg-sl-ink hover:text-white text-xs font-semibold text-sl-ink whitespace-nowrap transition-colors duration-150"
            >
              {copied ? (
