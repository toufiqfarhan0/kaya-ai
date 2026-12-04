"use client";

import React from "react";
import { Check, CheckCircle2, HelpCircle, Mic } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SiteLensResponse } from "@/lib/types";

interface Props {
  result: SiteLensResponse;
  resolvingKey: string | null;
  busy?: boolean;
  onResolveHandoff: (
    handoffId: string,
    selectedEntityId: string,
    decision?: "CONFIRM_ACTION" | "REJECT_FLAG"
  ) => void;
}

export function SiteWalkLedger({ result, resolvingKey, busy = false, onResolveHandoff }: Props) {
  const showWalk = result.tool === "process_site_walk_audio";
  const showHandoff = result.needs_human_review && Boolean(result.handoff_id);
  const showResolved = result.tool === "resolve_human_handoff" && result.matched_entities.length > 0;

  if (!showWalk && !showHandoff && !showResolved) return null;

  return (
    <section aria-label="Site walk actions and human review" className="p-4 sm:p-5 space-y-4 min-w-0">
      {showResolved && (
        <div className="rounded-none border border-sl-ink bg-sl-recessed p-4 text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-sl-ink shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
            <div className="space-y-1 min-w-0">
              <div className="text-sm font-bold text-sl-ink">
                Audited Handoff Receipt{" "}
                <span className="text-xs font-medium text-sl-secondary tabular-figures">
                  ({String(result.matched_entities[0]?.handoff_id ?? "")})
                </span>
              </div>
              <div className="text-sl-secondary tabular-figures">
                Decision: {String(result.matched_entities[0]?.decision ?? "")} / Entity:{" "}
                {String(result.matched_entities[0]?.selected_entity_id ?? "")}
              </div>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-none border border-sl-ink bg-sl-surface text-sl-ink text-xs font-semibold tabular-figures shrink-0">
            {result.matched_entities[0]?.created_new ? "New resolution" : "Idempotent replay"}
          </span>
        </div>
      )}

      {showWalk && result.matched_entities.length > 0 && (
        <div className="space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="w-7 h-7 rounded-none bg-sl-recessed border border-sl-hairline-strong flex items-center justify-center shrink-0"
              >
                <Mic className="w-3.5 h-3.5 text-sl-ink" strokeWidth={1.75} />
              </span>
              <h2 className="text-sm font-bold text-sl-ink">
                Extracted Site-Walk Records
              </h2>
            </div>
            <span className="text-xs tabular-figures text-sl-mute">
              {result.matched_entities.length} {result.matched_entities.length === 1 ? "entry" : "entries"}
            </span>
          </div>

          <ol className="relative pl-5 space-y-2.5 min-w-0 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-sl-hairline-strong">
            {result.matched_entities.map((item, idx) => {
              const itemKey = `${String(item.activity_id ?? item.asset_tag ?? item.title ?? idx)}-${String(item.timestamp ?? "")}-${idx}`;
              const delta = item.delta_days !== undefined ? Number(item.delta_days) : 0;
              const hasDelta = item.delta_days !== undefined && delta !== 0;
              const isSlip = delta > 0;

              return (
                <li
                  key={itemKey}
                  className="relative rounded-none border border-sl-hairline-strong bg-sl-surface px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-sm min-w-0"
                >
                  <span
                    aria-hidden="true"
                    className={`absolute -left-[18px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-none border-2 border-sl-surface ${
                      isSlip ? "bg-sl-brand" : "bg-sl-ink"
                    }`}
                  />

                  <div className="min-w-0 flex-1 flex flex-wrap items-center gap-2.5">
                    {Boolean(item.timestamp) && (
                      <span className="tabular-figures text-xs font-medium px-2 py-0.5 rounded-none bg-sl-recessed border border-sl-hairline-strong text-sl-secondary shrink-0">
                        {String(item.timestamp ?? "")}
                      </span>
                    )}
                    <span className="font-medium text-sl-ink break-words">
                      {String(item.title ?? item.asset_tag ?? item.activity_id ?? "")}
                    </span>
                  </div>

                  {hasDelta && (
                    <span
                      className={`tabular-figures text-xs font-semibold px-2 py-0.5 rounded-none border shrink-0 ${
                        isSlip
                          ? "bg-sl-brand-tint text-sl-brand border-sl-brand"
                          : "bg-sl-recessed text-sl-ink border-sl-ink"
                      }`}
                    >
                      {isSlip
                        ? `+${String(item.delta_days)}d slip`
                        : `${String(item.delta_days)}d ahead`}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {showHandoff && result.handoff_id && (
        <div className="rounded-none border border-sl-ink bg-sl-recessed p-4 space-y-3 min-w-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <HelpCircle className="w-4 h-4 text-sl-brand shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-sl-ink">
                Human Confirmation Required
              </h2>
              <p className="text-xs text-sl-secondary mt-0.5 leading-relaxed">
                {result.handoff_reason}
              </p>
            </div>
          </div>

          {result.candidates.length > 0 ? (
            <div className="space-y-2 min-w-0">
              {result.candidates.map((cand) => {
                const actionKey = `${result.handoff_id}:${cand.entity_id}`;
                const isThisBusy = resolvingKey === actionKey;
                return (
                  <Button
                    key={cand.entity_id}
                    variant="outline"
                    disabled={busy || Boolean(resolvingKey)}
                    onClick={() => onResolveHandoff(result.handoff_id!, cand.entity_id, "CONFIRM_ACTION")}
                    className="flex items-center justify-between gap-3 w-full min-h-[54px] h-auto text-left rounded-none border-sl-hairline-strong bg-sl-surface hover:border-sl-brand hover:bg-sl-surface px-3.5 py-2.5 whitespace-normal"
                  >
                    <span className="block min-w-0">
                      <span className="block text-sm font-semibold text-sl-ink break-words">
                        {cand.label}
                      </span>
                      <span className="block tabular-figures text-xs text-sl-mute mt-0.5">
                        ID {cand.entity_id} / Zone {cand.zone_id ?? "Unspecified"}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-none bg-sl-cmd text-white text-xs font-semibold shrink-0 whitespace-nowrap">
                      <Check className="w-3.5 h-3.5 text-sl-brand-bright" strokeWidth={2} aria-hidden="true" />
                      {isThisBusy ? "Saving…" : "Confirm"}
                    </span>
                  </Button>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-none border border-sl-hairline-strong bg-sl-surface p-3 text-xs text-sl-secondary">
              <span>Retake a clear capture or close this unverified review with an audit note.</span>
              <Button
                size="sm"
                variant="outline"
                disabled={busy || Boolean(resolvingKey)}
                onClick={() => onResolveHandoff(result.handoff_id!, result.handoff_id!, "REJECT_FLAG")}
              >
                {resolvingKey === `${result.handoff_id}:${result.handoff_id}`
                  ? "Closing…"
                  : "Acknowledge & close review"}
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
