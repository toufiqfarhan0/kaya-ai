import React from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Compass } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-screen sl-cmd-grid text-white flex flex-col items-center justify-center px-4 py-16">
      <div className="w-full max-w-md rounded-none border border-sl-cmd-border bg-sl-cmd-surface p-6 space-y-5">
        <div className="flex items-center justify-between gap-3 border-b border-sl-cmd-border pb-4">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-none bg-sl-brand-bright shrink-0"
            />
            <span className="text-sm font-bold text-white">SiteLens</span>
          </div>
          <span className="text-xs px-2 py-0.5 rounded-none border border-sl-cmd-border bg-sl-cmd text-sl-brand-bright tabular-figures font-semibold">
            404 Not Found
          </span>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sl-brand-bright">
            <Compass className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            <h1 className="text-xl font-bold tracking-tight text-white">
              Sheet or route not found
            </h1>
          </div>
          <p className="text-sm text-sl-cmd-mute leading-relaxed">
            The requested drawing route is outside this workspace. Return to the main inspection
            workbench or launch the full-screen cockpit.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-sl-cmd-border">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-none bg-sl-brand hover:bg-sl-brand-hover text-xs font-semibold text-white whitespace-nowrap transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            Return to Overview
          </Link>
          <Link
            href="/workbench"
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-none border border-sl-cmd-border bg-sl-cmd hover:border-sl-brand-bright text-xs font-semibold text-white whitespace-nowrap transition-colors"
          >
            Field cockpit
            <ArrowUpRight className="w-3.5 h-3.5 text-sl-brand-bright" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
