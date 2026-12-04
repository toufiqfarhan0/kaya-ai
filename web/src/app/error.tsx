"use client";

import React from "react";
import { Button } from "@/components/ui/button";

export default function GlobalRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-sl-canvas text-sl-ink flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-[2px] border border-sl-hairline-strong bg-sl-surface p-6 space-y-4">
        <h1 className="text-base font-semibold text-sl-accent">Unexpected interface error</h1>
        <p className="text-sm text-sl-secondary leading-relaxed">
          {error.message || "SiteLens encountered an unexpected rendering error."}
        </p>
        <Button onClick={() => reset()}>Reload workbench</Button>
      </div>
    </div>
  );
}
