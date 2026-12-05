"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronUp, Copy, Expand, ShieldCheck, Terminal } from "lucide-react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/dialog";
import { copyTextSafe } from "@/lib/clipboard";
import type { SiteLensResponse } from "@/lib/types";

interface Props {
  result: SiteLensResponse;
}

export function McpInspectorDrawer({ result }: Props) {
  const [open, setOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const drawerId = useId();
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setCopiedJson(false);
  }, [result.request_id]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const formattedJson = useMemo(() => {
    if (!open && !modalOpen && !copiedJson) return "";
    return JSON.stringify(result, null, 2);
  }, [result, open, modalOpen, copiedJson]);

  async function handleCopyJson() {
    const payload = JSON.stringify(result, null, 2);
    const ok = await copyTextSafe(payload);
    if (!ok) {
      toast.error("Clipboard copy unavailable");
      return;
    }
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    setCopiedJson(true);
    toast.success("Copied Amber MCP JSON payload");
    copyTimerRef.current = setTimeout(() => setCopiedJson(false), 1800);
  }

  return (
    <section aria-label="Amber MCP payload inspector" className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${drawerId}-panel`}
          onClick={() => setOpen((prev) => !prev)}
          className="flex flex-1 flex-wrap items-center justify-between gap-2 min-h-[44px] min-w-0 text-left rounded-inner px-1 -mx-1 hover:text-sl-brand transition-colors duration-150"
        >
          <span className="inline-flex flex-wrap items-center gap-2.5 min-w-0">
            <span
              aria-hidden="true"
              className="w-7 h-7 rounded-inner bg-sl-cmd text-white flex items-center justify-center shrink-0"
            >
              <Terminal className="w-3.5 h-3.5 text-sl-brand-bright" strokeWidth={1.75} />
            </span>
            <span className="text-sm font-medium text-sl-ink break-words">
              Amber MCP Contract Output{" "}
              <span className="text-xs font-normal text-sl-mute">({result.tool})</span>
            </span>
          </span>

          <span className="flex flex-wrap items-center gap-2 tabular-figures text-xs text-sl-mute shrink-0">
            <span className="inline-flex items-center gap-1 rounded-stock border border-sl-hairline bg-sl-recessed px-2 py-0.5 text-sl-ink font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-sl-brand shrink-0" strokeWidth={1.75} aria-hidden="true" />
              PII scrubbed
            </span>
            <span className="px-2 py-0.5 rounded-stock border border-sl-hairline bg-sl-recessed text-sl-secondary tabular-figures">
              {result.telemetry.latency_ms} ms
            </span>
            <span className="px-2 py-0.5 rounded-stock border border-sl-hairline bg-sl-recessed text-sl-secondary tabular-figures">
              ${result.telemetry.estimated_cost_usd.toFixed(5)}
            </span>
            {open ? (
              <ChevronUp className="w-4 h-4 text-sl-secondary" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-sl-secondary" strokeWidth={1.5} aria-hidden="true" />
            )}
          </span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            aria-label="Copy MCP JSON payload"
            onClick={() => void handleCopyJson()}
            className="inline-flex items-center justify-center min-h-[44px] px-3 gap-1.5 co-btn-card text-xs font-medium text-sl-ink whitespace-nowrap shrink-0"
          >
            {copiedJson ? (
              <Check className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{copiedJson ? "Copied" : "Copy JSON"}</span>
          </button>
          <button
            type="button"
            aria-label="Open MCP JSON dialog"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center justify-center h-11 w-11 co-btn-card text-sl-ink shrink-0"
          >
            <Expand className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      </div>

      {open && (
        <div
          id={`${drawerId}-panel`}
          className="border-t border-sl-hairline p-5 space-y-3.5 bg-sl-recessed"
        >
          <dl className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-sl-hairline rounded-inner bg-sl-surface text-xs">
            <div className="p-3.5 min-w-0">
              <dt className="font-medium text-sl-mute">
                Models
              </dt>
              <dd className="text-sl-ink mt-1 font-medium break-words">
                {result.telemetry.models_used.join(", ")}
              </dd>
            </div>
            <div className="p-3.5 min-w-0">
              <dt className="font-medium text-sl-mute">
                Privacy check
              </dt>
              <dd className="tabular-figures text-sl-ink mt-1 font-medium">
                Faces blurred: {result.privacy_audit.faces_blurred} (tracking off)
              </dd>
            </div>
            <div className="p-3.5 min-w-0">
              <dt className="font-medium text-sl-mute">
                Evidence hash
              </dt>
              <dd
                className="tabular-figures text-sl-ink mt-1 font-medium truncate"
                title={result.evidence_hash}
              >
                {result.evidence_hash}
              </dd>
            </div>
          </dl>

          <div className="rounded-inner bg-sl-cmd text-white overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-sl-cmd-border bg-sl-cmd-surface px-4 py-2 text-xs text-sl-cmd-mute tabular-figures">
              <span className="inline-flex items-center gap-2">
                <span aria-hidden="true" className="w-2 h-2 rounded-full bg-sl-brand-bright" />
                <span>application/json ({result.request_id})</span>
              </span>
              <span>{result.telemetry.mode}</span>
            </div>
            <pre className="max-h-80 overflow-auto overscroll-contain p-4 font-mono text-xs text-white leading-relaxed tabular-figures">
              {formattedJson}
            </pre>
          </div>
        </div>
      )}

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`Amber MCP Envelope \u2014 ${result.tool}`}
        subtitle={`Request ${result.request_id} / ${result.evidence_hash}`}
      >
        <div className="rounded-inner bg-sl-cmd text-white overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-sl-cmd-border bg-sl-cmd-surface px-4 py-2 text-xs text-sl-cmd-mute">
            <span>{result.tool} envelope</span>
            <button
              type="button"
              onClick={() => void handleCopyJson()}
              className="inline-flex items-center gap-1.5 rounded-stock border border-sl-cmd-border bg-sl-cmd px-3 py-1 text-xs font-medium text-white hover:border-sl-brand-bright whitespace-nowrap transition-colors"
            >
              {copiedJson ? (
                <>
                  <Check className="w-3 h-3 text-sl-brand-bright" strokeWidth={2} aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                  Copy JSON
                </>
              )}
            </button>
          </div>
          <pre className="p-4 font-mono text-xs text-white leading-relaxed whitespace-pre-wrap break-words tabular-figures">
            {formattedJson}
          </pre>
        </div>
      </Dialog>
    </section>
  );
}
