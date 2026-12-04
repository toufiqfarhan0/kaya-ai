"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SiteLensWorkbench } from "@/components/SiteLensWorkbench";
import type { ProjectOverview } from "@/lib/types";

export default function WorkbenchPage() {
  const [overview, setOverview] = useState<ProjectOverview | null>(null);
  const openHandoffs = overview?.open_handoffs.length ?? 0;

  return (
    <div className="min-h-screen bg-sl-canvas flex flex-col">
      <header className="sticky top-0 z-30 border-b border-sl-cmd-border bg-sl-cmd text-white px-4 sm:px-6 min-h-14 py-2.5 flex items-center">
        <div className="max-w-[1280px] w-full mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-none border border-sl-cmd-border bg-sl-cmd-surface hover:border-sl-brand-bright text-xs font-semibold text-white shrink-0 whitespace-nowrap transition-colors duration-150"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-sl-brand-bright" strokeWidth={1.75} aria-hidden="true" />
              Overview
            </Link>
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                aria-hidden="true"
                className="w-2.5 h-2.5 rounded-none bg-sl-brand-bright shrink-0"
              />
              <h1 className="text-lg font-bold tracking-tight text-white truncate">
                SiteLens Field Cockpit
              </h1>
              {overview && (
                <span className="hidden lg:inline-flex items-center rounded-none border border-sl-cmd-border bg-sl-cmd-surface px-2.5 py-0.5 text-xs text-sl-cmd-mute tabular-figures">
                  {overview.project_id}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-4 tabular-figures text-xs text-sl-cmd-mute shrink-0">
            {overview ? (
              <>
                <span className="hidden sm:inline">
                  {overview.zones.length} CAD zones
                </span>
                <span
                  className={
                    openHandoffs > 0
                      ? "inline-flex items-center border-b border-sl-brand-bright pb-0.5 text-sl-brand-bright font-semibold"
                      : ""
                  }
                >
                  {openHandoffs} open handoffs
                </span>
                <span>{overview.po_lines.length} PO lines indexed</span>
              </>
            ) : (
              <span>Connecting…</span>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-6 min-w-0">
        <SiteLensWorkbench onOverviewChange={setOverview} />
      </main>
    </div>
  );
}
