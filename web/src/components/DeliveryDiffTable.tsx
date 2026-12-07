"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Copy, PackageX } from "lucide-react";
import { toast } from "sonner";
import { copyTextSafe } from "@/lib/clipboard";
import type { SiteLensResponse } from "@/lib/types";

interface Props {
  result: SiteLensResponse;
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
  const hasVarianceRows = result.matched_entities.some(
    (r) => Number(r.variance ?? 0) !== 0 || String(r.status ?? "") === "UNEXPECTED"
  );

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
            className={`w-8 h-8 rounded-inner flex items-center justify-center shrink-0 ${
              hasVarianceRows
                ? "bg-sl-hold-tint text-sl-hold"
                : "bg-sl-recessed text-sl-ink"
            }`}
          >
            <PackageX className="w-4 h-4" strokeWidth={1.75} />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-medium text-sl-ink">
              Gate Packing Slip vs. Open Purchase Order
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {poId && (
            <span className="tabular-figures text-xs px-2.5 py-1 rounded-stock border border-sl-hairline-strong bg-sl-recessed text-sl-ink font-medium">
              {poId}
            </span>
          )}
          {hasVarianceRows && (
            <button
              type="button"
              onClick={() => void handleCopyOsdNotice()}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-1.5 co-btn-card text-xs font-medium text-sl-ink whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                  <span className="whitespace-nowrap">Copied OS&amp;D note</span>
                </>
              ) : copyErr ? (
                "Copy unavailable"
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                  <span className="whitespace-nowrap">Copy OS&amp;D hold</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Mobile stacked diff cards (< md) */}
      <ul className="md:hidden space-y-2.5" aria-label="Packing slip line variances">
        {result.matched_entities.map((row, idx) => {
          const openQty = Math.max(0, Number(row.remaining_open_qty ?? row.ordered_qty ?? 0));
          const deliveredQty = Math.max(0, Number(row.delivered_qty ?? 0));
          const variance = Number(row.variance ?? 0);
          const lineStatus = String(row.line_status ?? "OK");
          const isShort = variance < 0 || lineStatus === "SHORT";
          const isOver = variance > 0 || lineStatus === "OVER";
          const ratioPct = openQty > 0 ? Math.round((deliveredQty / openQty) * 100) : 100;
          const barPct = Math.min(100, Math.max(0, ratioPct));
          const rowKey = `mob-${String(row.po_line ?? "extra")}-${String(row.asset_tag ?? row.sku ?? idx)}`;
          const barColor = isShort ? "bg-sl-hold" : isOver ? "bg-sl-secondary" : "bg-sl-brand";
          const statusClasses = isShort
            ? "bg-sl-hold-tint text-sl-hold"
            : isOver
              ? "bg-sl-recessed text-sl-ink"
              : "bg-sl-brand-tint text-sl-brand";
          const varianceClasses = isShort
            ? "bg-sl-hold-tint text-sl-hold"
            : "bg-sl-recessed text-sl-ink";

          return (
            <li
              key={rowKey}
              className={`rounded-inner border border-sl-hairline-strong p-3.5 space-y-2.5 text-xs ${
                isShort ? "bg-sl-hold-tint/55" : "bg-sl-surface"
              }`}
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="min-w-0 space-y-0.5">
                  <div className="tabular-figures font-semibold text-sl-ink break-words">
                    {row.po_line != null ? `L${String(row.po_line)} · ` : ""}
                    {String(row.asset_tag ?? "")}
                  </div>
                  <div className="text-sl-mute tabular-figures break-words">
                    {String(row.sku ?? "")}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`inline-flex items-center justify-center min-w-[2.25rem] px-2 py-0.5 rounded-stock tabular-figures font-medium ${varianceClasses}`}
                  >
                    {variance > 0 ? `+${variance}` : String(variance)}
                  </span>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-stock font-medium whitespace-nowrap ${statusClasses}`}
                  >
                    {lineStatus}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 text-sl-secondary tabular-figures">
                <span>Open: <strong className="text-sl-ink">{openQty}</strong></span>
                <span>Delivered: <strong className="text-sl-ink">{deliveredQty}</strong></span>
                <span>{ratioPct}%</span>
              </div>

              <div
                role="progressbar"
                aria-label={`Mobile receipt ratio for ${String(row.asset_tag ?? row.sku ?? "line")}`}
                aria-valuenow={barPct}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2 w-full rounded-inner bg-sl-recessed overflow-hidden"
              >
                <div
                  style={{ transform: `scaleX(${barPct / 100})` }}
                  className={`h-full w-full origin-left rounded-inner transition-transform duration-300 ${barColor}`}
                />
              </div>
            </li>
          );
        })}
      </ul>

      {/* Desktop reconciliation table (>= md) */}
      <div className="hidden md:block overflow-x-auto rounded-inner border border-sl-hairline-strong bg-sl-surface">
        <table className="w-full text-left text-sm border-collapse">
          <thead>
            <tr className="border-b border-sl-hairline bg-sl-recessed text-sl-ink text-xs font-medium">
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
                ? "bg-sl-hold"
                : isOver
                  ? "bg-sl-secondary"
                  : "bg-sl-brand";

              const statusClasses = isShort
                ? "bg-sl-hold-tint text-sl-hold"
                : isOver
                  ? "bg-sl-recessed text-sl-ink"
                  : "bg-sl-brand-tint text-sl-brand";

              const varianceClasses = isShort
                ? "bg-sl-hold-tint text-sl-hold"
                : "bg-sl-recessed text-sl-ink";

              return (
                <tr
                  key={rowKey}
                  className={
                    isShort
                      ? "bg-sl-hold-tint/55 hover:bg-sl-hold-tint transition-colors"
                      : "bg-sl-surface hover:bg-sl-recessed/60 transition-colors"
                  }
                >
                  <td className="py-2.5 px-3 tabular-figures text-xs text-sl-mute whitespace-nowrap">
                    {row.po_line != null ? `L${String(row.po_line)}` : "-"}
                  </td>
                  <td className="py-2.5 px-3 min-w-0">
                    <div className="tabular-figures text-xs font-medium text-sl-ink">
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
                        className="h-2 flex-1 rounded-inner bg-sl-recessed overflow-hidden"
                      >
                        <div
                          style={{ transform: `scaleX(${barPct / 100})` }}
                          className={`h-full w-full origin-left rounded-inner transition-transform duration-300 ${barColor}`}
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
                      className={`inline-flex items-center justify-center min-w-[2.25rem] px-2 py-0.5 rounded-stock tabular-figures text-xs font-medium ${varianceClasses}`}
                    >
                      {variance > 0 ? `+${variance}` : String(variance)}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-stock text-xs font-medium whitespace-nowrap ${statusClasses}`}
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
