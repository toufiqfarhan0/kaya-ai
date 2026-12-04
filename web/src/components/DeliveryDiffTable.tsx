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
                <>
                  <Check className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                  Copied OS&amp;D note
                </>
              ) : copyErr ? (
                "Copy unavailable"
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  Copy OS&amp;D hold
                </>
              )}
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-none border border-sl-hairline-strong bg-sl-surface">
        <table className="w-full text-left text-sm border-collapse">
          <thead>
            <tr className="border-b border-sl-hairline-strong bg-sl-recessed text-sl-ink text-xs font-semibold">
              <th className="py-2.5 px-3">Line</th>
              <th className="py-2.5 px-3">Tag / SKU</th>
              <th className="py-2.5 px-3">Receipt ratio</th>
              <th className="py-2.5 px-3 text-right">Open</th>
              <th className="py-2.5 px-3 text-right">Delivered</th>
              <th className="py-2.5 px-3 text-right">Variance</th>
              <th className="py-2.5 px-3 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sl-hairline">
            {result.matched_entities.map((row, idx) => {
              const openQty = Math.max(0, Number(row.remaining_open_qty ?? row.ordered_qty ?? 0));
              const deliveredQty = Math.max(0, Number(row.delivered_qty ?? 0));
              const variance = Number(row.variance ?? 0);
              const lineStatus = String(row.line_status ?? "OK");
              const isShort = variance < 0 || lineStatus === "SHORT";
              const isOver = variance > 0 || lineStatus === "OVER";
              const ratioPct =
                openQty > 0 ? Math.round((deliveredQty / openQty) * 100) : 100;
              const barPct = Math.min(100, Math.max(0, ratioPct));
              const rowKey = `${String(row.po_line ?? "extra")}-${String(row.asset_tag ?? row.sku ?? idx)}`;

              const barColor = isShort
                ? "bg-sl-brand"
                : isOver
                  ? "bg-sl-secondary"
                  : "bg-sl-ink";

              const statusClasses = isShort
                ? "bg-sl-brand-tint text-sl-brand border-sl-brand"
                : isOver
                  ? "bg-sl-recessed text-sl-ink border-sl-ink"
                  : "bg-sl-recessed text-sl-ink border-sl-hairline-strong";

              const varianceClasses = isShort
                ? "bg-sl-brand-tint text-sl-brand border-sl-brand/50"
                : "bg-sl-recessed text-sl-ink border-sl-hairline-strong";

              return (
                <tr
                  key={rowKey}
                  className={
                    isShort
                      ? "bg-sl-brand-tint/60 hover:bg-sl-brand-tint transition-colors"
                      : "bg-sl-surface hover:bg-sl-recessed/60 transition-colors"
                  }
                >
                  <td className="py-2.5 px-3 tabular-figures text-xs text-sl-mute whitespace-nowrap">
                    {row.po_line != null ? `L${String(row.po_line)}` : "-"}
                  </td>
                  <td className="py-2.5 px-3 min-w-0">
                    <div className="tabular-figures text-xs font-semibold text-sl-ink">
                      {String(row.asset_tag ?? "")}
                    </div>
                    <div className="text-xs text-sl-mute break-words tabular-figures">
                      {String(row.sku ?? "")}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 min-w-[130px]">
                    <div className="flex items-center gap-2.5">
                      <div
                        role="progressbar"
                        aria-label={`Receipt ratio for ${String(row.asset_tag ?? row.sku ?? "line")}`}
                        aria-valuenow={barPct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="h-2 flex-1 rounded-none bg-sl-recessed overflow-hidden border border-sl-hairline-strong"
                      >
                        <div
                          style={{ transform: `scaleX(${barPct / 100})` }}
                          className={`h-full w-full origin-left rounded-none transition-transform duration-300 ${barColor}`}
                        />
                      </div>
                      <span className="tabular-figures text-xs font-medium text-sl-secondary w-10 text-right">
                        {ratioPct}%
                      </span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-figures text-xs font-medium text-sl-ink">
                    {openQty}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-figures text-xs font-medium text-sl-ink">
                    {deliveredQty}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <span
                      className={`inline-flex items-center justify-center min-w-[2.25rem] px-2 py-0.5 rounded-none border tabular-figures text-xs font-semibold ${varianceClasses}`}
                    >
                      {variance > 0 ? `+${variance}` : String(variance)}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-none border text-xs font-semibold whitespace-nowrap ${statusClasses}`}
                    >
                      {lineStatus}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
