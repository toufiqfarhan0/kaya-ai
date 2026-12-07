"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { select } from "d3-selection";
import { zoom, zoomIdentity, type ZoomBehavior } from "d3-zoom";
import { Maximize2, RotateCcw, RotateCw, ZoomIn, ZoomOut } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { HintTooltip } from "@/components/ui/tooltip";
import { boxFaces, polygonPoints, project, rotate, type Azimuth } from "@/lib/iso/projection";
import {
  buildSiteIsoScene,
  SLAB_THICKNESS,
  sortBlocksForAzimuth,
  type IsoBlock,
  type IsoTone,
  type SiteIsoScene,
} from "@/lib/iso/siteScene";
import type { ProjectOverview, SiteLensResponse } from "@/lib/types";

interface Props {
  projectId: string;
  overview: ProjectOverview | null;
  result: SiteLensResponse | null;
  tallSplit?: boolean;
}

const TONE_PALETTE: Record<IsoTone, { roof: string; left: string; right: string; stroke: string; labelBg: string }> = {
  hold: {
    roof: "#DC4C2E",
    left: "#B9371D",
    right: "#932813",
    stroke: "#7A1F0D",
    labelBg: "#C43E22",
  },
  verified: {
    roof: "#F06A3D",
    left: "#D9572B",
    right: "#B8431D",
    stroke: "#8F2F12",
    labelBg: "#D9572B",
  },
  target: {
    roof: "#2D2C29",
    left: "#1E1D1B",
    right: "#141413",
    stroke: "#0B0B0A",
    labelBg: "#141413",
  },
  warn: {
    roof: "#EAB308",
    left: "#CA8A04",
    right: "#A16207",
    stroke: "#713F12",
    labelBg: "#B45309",
  },
  neutral: {
    roof: "#EFECE4",
    left: "#DCD7CC",
    right: "#C8C2B5",
    stroke: "#9C9689",
    labelBg: "#57534E",
  },
};

function IsoLegend() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-sl-secondary">
      <span className="inline-flex items-center gap-1.5">
        <span className="w-2.5 h-2.5 rounded-sm bg-[#DC4C2E] inline-block" aria-hidden="true" />
        Observed Hold / Short
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="w-2.5 h-2.5 rounded-sm bg-[#141413] inline-block" aria-hidden="true" />
        Specified Target
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="w-2.5 h-2.5 rounded-sm bg-[#F06A3D] inline-block" aria-hidden="true" />
        Verified / Destination
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="w-2.5 h-2.5 rounded-sm bg-[#EAB308] inline-block" aria-hidden="true" />
        Staged Rack / Ambiguous
      </span>
    </div>
  );
}

interface IsoSceneSvgProps {
  svgRef: React.RefObject<SVGSVGElement | null>;
  gCameraRef: React.RefObject<SVGGElement | null>;
  markerSuffix: string;
  projectId: string;
  width: number;
  height: number;
  originY: number;
  scene: SiteIsoScene;
  sortedBlocks: ReturnType<typeof sortBlocksForAzimuth>;
  azimuth: Azimuth;
  selectedBlock: IsoBlock | null;
  blockScreenCenters: Map<string, { x: number; y: number }>;
  onSelectBlock: (b: IsoBlock) => void;
  className: string;
}

function IsoSceneSvg({
  svgRef,
  gCameraRef,
  markerSuffix,
  projectId,
  width,
  height,
  originY,
  scene,
  sortedBlocks,
  azimuth,
  selectedBlock,
  blockScreenCenters,
  onSelectBlock,
  className,
}: IsoSceneSvgProps) {
  const holdMarkerId = `iso-arrow-hold-${markerSuffix}`;
  const okMarkerId = `iso-arrow-ok-${markerSuffix}`;

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid meet"
      aria-label={`Interactive 3D isometric building visualization for ${projectId}`}
      className={className}
    >
      <defs>
        <marker
          id={holdMarkerId}
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#C43E22" />
        </marker>
        <marker
          id={okMarkerId}
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#D9572B" />
        </marker>
      </defs>

      <g ref={gCameraRef}>
        <g transform={`translate(${width / 2}, ${originY})`}>
          {scene.slabs.map((slab) => {
            const slabCenter = rotate(slab.cx, slab.cy, azimuth);
            const slabExt = azimuth % 2 === 1 ? { hx: slab.hy, hy: slab.hx } : { hx: slab.hx, hy: slab.hy };
            const slabFaces = boxFaces(
              slabCenter.x,
              slabCenter.y,
              slabExt.hx,
              slabExt.hy,
              SLAB_THICKNESS,
              slab.zBase - SLAB_THICKNESS
            );
            const slabLabelAnchor = project(-slabExt.hx, slabExt.hy, slab.zBase);
            const floorBlocks = sortedBlocks.filter((item) => item.block.level === slab.level);

            return (
              <g key={slab.level}>
                <polygon
                  points={polygonPoints(slabFaces.left)}
                  fill="#DFDDD4"
                  stroke="#B9B5A9"
                  strokeWidth="0.9"
                />
                <polygon
                  points={polygonPoints(slabFaces.right)}
                  fill="#CBC7BC"
                  stroke="#B9B5A9"
                  strokeWidth="0.9"
                />
                <polygon
                  points={polygonPoints(slabFaces.roof)}
                  fill="#FDFCF8"
                  fillOpacity="0.92"
                  stroke="#8C887D"
                  strokeWidth="1.1"
                />
                <text
                  x={slabLabelAnchor.x - 10}
                  y={slabLabelAnchor.y + 4}
                  textAnchor="end"
                  fontSize="10.5"
                  fontWeight="600"
                  fill="#44403C"
                >
                  {slab.level}
                </text>

                {floorBlocks.map(({ block, rx, ry, rhx, rhy }) => {
                  const faces = boxFaces(rx, ry, rhx, rhy, block.height, block.zBase);
                  const pal = TONE_PALETTE[block.tone];
                  const isSelected = selectedBlock?.id === block.id;

                  return (
                    <g
                      key={block.id}
                      role="button"
                      tabIndex={0}
                      aria-pressed={isSelected}
                      aria-label={`${block.label} on ${block.level}: ${block.subtitle}`}
                      onClick={() => onSelectBlock(block)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectBlock(block);
                        }
                      }}
                      className="cursor-pointer"
                    >
                      <title>{`${block.label} (${block.level}) — ${block.subtitle}`}</title>
                      <polygon
                        points={polygonPoints(faces.left)}
                        fill={pal.left}
                        stroke={isSelected ? "#141413" : pal.stroke}
                        strokeWidth={isSelected ? "1.8" : "0.9"}
                      />
                      <polygon
                        points={polygonPoints(faces.right)}
                        fill={pal.right}
                        stroke={isSelected ? "#141413" : pal.stroke}
                        strokeWidth={isSelected ? "1.8" : "0.9"}
                      />
                      <polygon
                        points={polygonPoints(faces.roof)}
                        fill={pal.roof}
                        stroke={isSelected ? "#141413" : pal.stroke}
                        strokeWidth={isSelected ? "1.8" : "1"}
                      />
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* Highlighted & selected block badges rendered above floor slabs */}
          {sortedBlocks
            .filter(({ block }) => block.tone !== "neutral" || Boolean(block.badge) || selectedBlock?.id === block.id)
            .map(({ block, rx, ry }) => {
              const pal = TONE_PALETTE[block.tone];
              const roofTop = project(rx, ry, block.zBase + block.height);
              const fullLabel = block.badge ? `${block.label} · ${block.badge}` : block.label;
              const pillW = Math.max(58, fullLabel.length * 5.8 + 16);
              return (
                <g
                  key={`badge-${block.id}`}
                  transform={`translate(${roofTop.x.toFixed(1)}, ${(roofTop.y - 10).toFixed(1)})`}
                  pointerEvents="none"
                >
                  <rect
                    x={-(pillW / 2)}
                    y="-13"
                    width={pillW}
                    height="17"
                    rx="3.5"
                    fill={block.tone === "neutral" ? "#FFFFFF" : pal.labelBg}
                    stroke={pal.stroke}
                    strokeWidth="0.8"
                  />
                  <text
                    x="0"
                    y="-2"
                    textAnchor="middle"
                    fontSize="9"
                    fontWeight="700"
                    fill={block.tone === "neutral" ? "#141413" : "#FFFFFF"}
                  >
                    {fullLabel}
                  </text>
                </g>
              );
            })}

          {/* Cross-floor / spatial mismatch & transfer arcs */}
          {scene.arcs.map((arc) => {
            const p0 = blockScreenCenters.get(arc.fromBlockId);
            const p1 = blockScreenCenters.get(arc.toBlockId);
            if (!p0 || !p1) return null;
            const mx = (p0.x + p1.x) / 2 - 22;
            const my = Math.min(p0.y, p1.y) - 44;
            const color = arc.tone === "hold" ? "#C43E22" : "#D9572B";
            const markerId = arc.tone === "hold" ? `url(#${holdMarkerId})` : `url(#${okMarkerId})`;
            const arcWidth = Math.max(120, arc.label.length * 5.8 + 20);
            return (
              <g key={arc.id} pointerEvents="none">
                <path
                  d={`M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`}
                  fill="none"
                  stroke={color}
                  strokeWidth="2.4"
                  strokeDasharray="6 4"
                  markerEnd={markerId}
                />
                <rect x={mx - arcWidth / 2} y={my - 14} width={arcWidth} height="18" rx="4" fill="#141413" />
                <text x={mx} y={my - 2} textAnchor="middle" fontSize="9" fontWeight="600" fill="#FAF9F5">
                  {arc.label}
                </text>
              </g>
            );
          })}
        </g>
      </g>
    </svg>
  );
}

export function SiteIsoMap({ projectId, overview, result, tallSplit = false }: Props) {
  const uid = useId().replace(/:/g, "");
  const [azimuth, setAzimuth] = useState<Azimuth>(0);
  const [selectedBlock, setSelectedBlock] = useState<IsoBlock | null>(null);
  const [zoomModalOpen, setZoomModalOpen] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const gCameraRef = useRef<SVGGElement | null>(null);
  const zoomBehaviorRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);

  const modalSvgRef = useRef<SVGSVGElement | null>(null);
  const modalCameraRef = useRef<SVGGElement | null>(null);
  const modalZoomBehaviorRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);

  const scene = useMemo(() => buildSiteIsoScene(projectId, overview, result), [projectId, overview, result]);
  const sortedBlocks = useMemo(() => sortBlocksForAzimuth(scene.blocks, azimuth), [scene.blocks, azimuth]);

  useEffect(() => {
    setSelectedBlock(null);
  }, [result?.request_id, projectId]);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const svgSel = select(svgEl);
    const zb = zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.5, 4])
      .on("zoom", (event) => {
        if (gCameraRef.current) {
          gCameraRef.current.setAttribute("transform", event.transform.toString());
        }
      });
    zoomBehaviorRef.current = zb;
    svgSel.call(zb).on("dblclick.zoom", null);
    return () => {
      svgSel.on(".zoom", null);
    };
  }, []);

  useEffect(() => {
    if (!zoomModalOpen) return;
    const svgEl = modalSvgRef.current;
    if (!svgEl) return;
    const svgSel = select(svgEl);
    const zb = zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.5, 4])
      .on("zoom", (event) => {
        if (modalCameraRef.current) {
          modalCameraRef.current.setAttribute("transform", event.transform.toString());
        }
      });
    modalZoomBehaviorRef.current = zb;
    svgSel.call(zb).on("dblclick.zoom", null);
    return () => {
      svgSel.on(".zoom", null);
    };
  }, [zoomModalOpen]);

  function handleZoomBy(factor: number, inModal = false) {
    const targetSvg = inModal ? modalSvgRef.current : svgRef.current;
    const targetBehavior = inModal ? modalZoomBehaviorRef.current : zoomBehaviorRef.current;
    if (!targetSvg || !targetBehavior) return;
    select(targetSvg).call(targetBehavior.scaleBy, factor);
  }

  function handleResetCamera(inModal = false) {
    const targetSvg = inModal ? modalSvgRef.current : svgRef.current;
    const targetBehavior = inModal ? modalZoomBehaviorRef.current : zoomBehaviorRef.current;
    if (!targetSvg || !targetBehavior) return;
    select(targetSvg).call(targetBehavior.transform, zoomIdentity);
  }

  const blockScreenCenters = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    for (const item of sortedBlocks) {
      map.set(item.block.id, project(item.rx, item.ry, item.block.zBase + item.block.height));
    }
    return map;
  }, [sortedBlocks]);

  const width = tallSplit ? 540 : 720;
  const height = tallSplit ? 580 : 490;
  const topFloorOffset = Math.max(0, scene.slabs.length - 1) * 82;
  const originY = (tallSplit ? 345 : 295) + topFloorOffset * 0.44;

  const controlButtons = (inModal: boolean) => (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={() => setAzimuth(((azimuth + 1) % 4) as Azimuth)}
        className="min-h-[36px] px-2.5 py-1 co-btn-card inline-flex items-center gap-1 text-xs font-medium text-sl-ink"
        aria-label={inModal ? "Rotate enlarged isometric building 90 degrees" : "Rotate isometric building 90 degrees"}
      >
        <RotateCw className="w-3.5 h-3.5 text-sl-brand" strokeWidth={1.75} aria-hidden="true" />
        <span>Rotate 90°</span>
      </button>
      <button
        type="button"
        onClick={() => handleZoomBy(1.2, inModal)}
        className="min-h-[36px] px-2 py-1 co-btn-card inline-flex items-center text-xs text-sl-ink"
        aria-label={inModal ? "Zoom in enlarged isometric map" : "Zoom in isometric map"}
      >
        <ZoomIn className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => handleZoomBy(0.84, inModal)}
        className="min-h-[36px] px-2 py-1 co-btn-card inline-flex items-center text-xs text-sl-ink"
        aria-label={inModal ? "Zoom out enlarged isometric map" : "Zoom out isometric map"}
      >
        <ZoomOut className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => handleResetCamera(inModal)}
        className="min-h-[36px] px-2 py-1 co-btn-card inline-flex items-center text-xs text-sl-ink"
        aria-label={inModal ? "Reset enlarged isometric view" : "Reset isometric view"}
      >
        <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
      </button>
      {!inModal && (
        <HintTooltip label="Inspect full 3D isometric floor stack">
          <button
            type="button"
            onClick={() => setZoomModalOpen(true)}
            aria-label="Inspect full 3D isometric map"
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 co-btn-card text-xs font-medium text-sl-ink whitespace-nowrap shrink-0"
          >
            <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Zoom</span>
          </button>
        </HintTooltip>
      )}
    </div>
  );

  return (
    <div className={tallSplit ? "flex flex-col flex-1 h-full space-y-3 min-w-0" : "space-y-3 min-w-0"}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="font-semibold text-sl-ink">3D Isometric Floor Stack</span>
          <span className="rounded-stock border border-sl-hairline bg-sl-recessed px-2 py-0.5 text-sl-secondary tabular-figures">
            {scene.slabs.length} floors · Angle {azimuth * 90}°
          </span>
        </div>

        {controlButtons(false)}
      </div>

      <div
        role="region"
        aria-label={`Interactive 3D isometric building map for ${projectId}`}
        className={`relative rounded-inner border border-sl-hairline-strong bg-[#F8F6F0] overflow-hidden ${
          tallSplit ? "flex-1 flex flex-col min-h-[460px] lg:min-h-[540px]" : ""
        }`}
      >
        <IsoSceneSvg
          svgRef={svgRef}
          gCameraRef={gCameraRef}
          markerSuffix={`inline-${uid}`}
          projectId={projectId}
          width={width}
          height={height}
          originY={originY}
          scene={scene}
          sortedBlocks={sortedBlocks}
          azimuth={azimuth}
          selectedBlock={selectedBlock}
          blockScreenCenters={blockScreenCenters}
          onSelectBlock={setSelectedBlock}
          className={
            tallSplit
              ? "w-full flex-1 h-[460px] lg:h-full lg:min-h-[540px] block cursor-grab active:cursor-grabbing select-none"
              : "w-full h-[360px] sm:h-[440px] block cursor-grab active:cursor-grabbing select-none"
          }
        />

        {selectedBlock && (
          <div className="border-t border-sl-hairline bg-sl-surface px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <span className="font-semibold text-sl-ink">{selectedBlock.label}</span>
              <span className="text-sl-mute mx-1.5">·</span>
              <span className="text-sl-secondary">{selectedBlock.level}</span>
              <span className="text-sl-mute mx-1.5">—</span>
              <span className="text-sl-ink">{selectedBlock.subtitle}</span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedBlock(null)}
              className="min-h-[36px] px-2.5 text-xs font-medium text-sl-secondary hover:text-sl-ink underline"
            >
              Clear selection
            </button>
          </div>
        )}
      </div>

      <IsoLegend />

      <Dialog
        open={zoomModalOpen}
        onClose={() => setZoomModalOpen(false)}
        title="3D Isometric Floor Stack"
        subtitle={`${projectId} · ${scene.slabs.length} floors · Angle ${azimuth * 90}°`}
        className="max-w-5xl"
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border border-sl-hairline-strong bg-sl-recessed px-3 py-2 rounded-inner">
            <span className="text-xs text-sl-secondary">
              Drag to pan, scroll or use controls to zoom, and click any floor zone to inspect details.
            </span>
            {controlButtons(true)}
          </div>

          <div className="rounded-inner border border-sl-hairline-strong bg-[#F8F6F0] overflow-hidden">
            <IsoSceneSvg
              svgRef={modalSvgRef}
              gCameraRef={modalCameraRef}
              markerSuffix={`modal-${uid}`}
              projectId={projectId}
              width={720}
              height={520}
              originY={310 + topFloorOffset * 0.44}
              scene={scene}
              sortedBlocks={sortedBlocks}
              azimuth={azimuth}
              selectedBlock={selectedBlock}
              blockScreenCenters={blockScreenCenters}
              onSelectBlock={setSelectedBlock}
              className="w-full h-[60vh] block cursor-grab active:cursor-grabbing select-none"
            />
          </div>

          {selectedBlock && (
            <div className="rounded-inner border border-sl-hairline bg-sl-recessed px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-semibold text-sl-ink">{selectedBlock.label}</span>
                <span className="text-sl-mute mx-1.5">·</span>
                <span className="text-sl-secondary">{selectedBlock.level}</span>
                <span className="text-sl-mute mx-1.5">—</span>
                <span className="text-sl-ink">{selectedBlock.subtitle}</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBlock(null)}
                className="px-2 text-xs font-medium text-sl-secondary hover:text-sl-ink underline"
              >
                Clear selection
              </button>
            </div>
          )}

          <IsoLegend />
        </div>
      </Dialog>
    </div>
  );
}
