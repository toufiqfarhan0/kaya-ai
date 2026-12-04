import React from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Compass } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-screen co-desk text-sl-ink flex flex-col items-center justify-center px-4 py-16">
      <div className="w-full max-w-md co-stock-cast p-7 space-y-5">
        <div className="flex items-center justify-between gap-3 border-b border-sl-hairline pb-4">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-none shrink-0"
              style={{ backgroundColor: "var(--color-mark)" }}
            />
            <span className="font-display text-sm font-semibold text-sl-ink">SiteLens</span>
          </div>
          <span className="text-xs px-2.5 py-0.5 rounded-stock border border-sl-hairline-strong bg-sl-recessed text-sl-brand tabular-figures font-medium">
            404 Not Found
          </span>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sl-brand">
            <Compass className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            <h1 className="font-display text-xl font-semibold tracking-tight text-sl-ink">
              Sheet or route not found
            </h1>
          </div>
          <p className="text-sm text-sl-secondary leading-relaxed">
            The requested drawing route is outside this workspace. Return to the main inspection
            page to run checks in the live workbench.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-sl-hairline">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 min-h-[44px] px-5 py-2 co-btn-ink text-xs font-medium whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            Return to Overview
          </Link>
          <Link
            href="/#workbench"
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 co-btn-card text-xs font-medium whitespace-nowrap"
          >
            Live workbench
            <ArrowUpRight className="w-3.5 h-3.5 text-sl-brand" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
