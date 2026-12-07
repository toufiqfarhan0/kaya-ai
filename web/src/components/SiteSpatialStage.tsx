"use client";

import React, { useEffect, useState } from "react";
import { Box, Layers, Map as MapIcon } from "lucide-react";
import { FloorplanOverlay } from "@/components/FloorplanOverlay";
import { SiteBimViewer } from "@/components/SiteBimViewer";
import { SiteIsoMap } from "@/components/SiteIsoMap";
import type { ProjectOverview, SiteLensResponse } from "@/lib/types";

type SpatialViewMode = "iso_cad" | "iso" | "bim" | "cad";

interface Props {
  projectId: string;
  overview: ProjectOverview | null;
  result: SiteLensResponse | null;
}

function hasCoordsObject(val: unknown): boolean {
  if (!val || typeof val !== "object") return false;
  const obj = val as Record<string, unknown>;
  return typeof obj.sheet === "string" && typeof obj.svg_file === "string";
}

export function SiteSpatialStage({ projectId, overview, result }: Props) {
  const firstEntity = result?.matched_entities[0];
  const hasCadPlates =
    result !== null &&
    (result.tool === "verify_site_equipment" || result.tool === "locate_material") &&
    Boolean(
      firstEntity &&
        (hasCoordsObject(firstEntity.observed_coords) ||
          hasCoordsObject(firstEntity.expected_coords) ||
          hasCoordsObject(firstEntity.storage_coords) ||
          hasCoordsObject(firstEntity.target_coords))
    );

  const [viewMode, setViewMode] = useState<SpatialViewMode>(hasCadPlates ? "iso_cad" : "iso");

  useEffect(() => {
    setViewMode((prev) => {
      if (prev === "bim") return "bim";
      return hasCadPlates ? "iso_cad" : "iso";
    });
  }, [hasCadPlates, result?.request_id]);

  return (
    <section
      aria-label="3D spatial visualization and engineering drawings"
      className="divide-y divide-sl-hairline min-w-0"
    >
      <div className="px-4 sm:px-5 py-3 bg-sl-surface flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-sl-ink">
          <Layers className="w-4 h-4 text-sl-brand shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>Spatial Map &amp; 3D BIM Twin</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Spatial view mode">
          {hasCadPlates && (
            <button
              type="button"
              onClick={() => setViewMode("iso_cad")}
              aria-pressed={viewMode === "iso_cad"}
              className={`min-h-[36px] px-2.5 py-1 rounded-stock text-xs font-medium border transition-colors ${
                viewMode === "iso_cad"
                  ? "bg-sl-cmd text-white border-sl-cmd"
                  : "bg-sl-recessed text-sl-secondary border-sl-hairline hover:text-sl-ink"
              }`}
            >
              3D + 2D Split
            </button>
          )}
          <button
            type="button"
            onClick={() => setViewMode("iso")}
            aria-pressed={viewMode === "iso"}
            className={`min-h-[36px] px-2.5 py-1 rounded-stock inline-flex items-center gap-1 text-xs font-medium border transition-colors ${
              viewMode === "iso"
                ? "bg-sl-cmd text-white border-sl-cmd"
                : "bg-sl-recessed text-sl-secondary border-sl-hairline hover:text-sl-ink"
            }`}
          >
            <Layers className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>3D Isometric</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("bim")}
            aria-pressed={viewMode === "bim"}
            className={`min-h-[36px] px-2.5 py-1 rounded-stock inline-flex items-center gap-1 text-xs font-medium border transition-colors ${
              viewMode === "bim"
                ? "bg-sl-cmd text-white border-sl-cmd"
                : "bg-sl-recessed text-sl-secondary border-sl-hairline hover:text-sl-ink"
            }`}
          >
            <Box className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>3D BIM (.ifc)</span>
          </button>
          {hasCadPlates && (
            <button
              type="button"
              onClick={() => setViewMode("cad")}
              aria-pressed={viewMode === "cad"}
              className={`min-h-[36px] px-2.5 py-1 rounded-stock inline-flex items-center gap-1 text-xs font-medium border transition-colors ${
                viewMode === "cad"
                  ? "bg-sl-cmd text-white border-sl-cmd"
                  : "bg-sl-recessed text-sl-secondary border-sl-hairline hover:text-sl-ink"
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>2D CAD</span>
            </button>
          )}
        </div>
      </div>

      {viewMode === "iso_cad" && hasCadPlates && result ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-sl-hairline items-stretch min-w-0 bg-sl-surface">
          <div className="p-4 sm:p-5 min-w-0 flex flex-col">
            <SiteIsoMap projectId={projectId} overview={overview} result={result} tallSplit />
          </div>
          <div className="min-w-0 flex flex-col">
            <FloorplanOverlay result={result} compactLayout />
          </div>
        </div>
      ) : null}

      {(viewMode === "iso" || (viewMode === "iso_cad" && (!hasCadPlates || !result))) && (
        <div className="p-4 sm:p-5 bg-sl-surface min-w-0">
          <SiteIsoMap projectId={projectId} overview={overview} result={result} />
        </div>
      )}

      {viewMode === "bim" && (
        <div className="p-4 sm:p-5 bg-sl-surface min-w-0">
          <SiteBimViewer projectId={projectId} />
        </div>
      )}

      {hasCadPlates && viewMode === "cad" && result && (
        <FloorplanOverlay result={result} />
      )}
    </section>
  );
}
