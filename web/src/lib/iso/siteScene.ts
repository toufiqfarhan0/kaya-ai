/**
 * Transforms SiteLens SQLite project overview + active inspection result into
 * a stacked 3D Isometric scene (Atlas-style floor slabs, extruded equipment/zone blocks,
 * and cross-floor / rack-to-room arcs across all 4 workflows).
 */

import type { DrawingZone, ProjectOverview, SiteLensResponse } from "@/lib/types";
import type { Azimuth } from "./projection";
import { depthOf, rotate, rotateExtent } from "./projection";

export type IsoTone = "neutral" | "hold" | "verified" | "target" | "warn";

export interface IsoFloorSlab {
  level: string;
  tierIndex: number;
  zBase: number;
  thickness: number;
  cx: number;
  cy: number;
  hx: number;
  hy: number;
  zoneCount: number;
}

export interface IsoBlock {
  id: string;
  label: string;
  subtitle: string;
  kind: "zone" | "equipment" | "cargo" | "rack";
  level: string;
  zBase: number;
  height: number;
  wx: number;
  wy: number;
  hx: number;
  hy: number;
  tone: IsoTone;
  badge?: string;
}

export interface IsoArc {
  id: string;
  fromBlockId: string;
  toBlockId: string;
  label: string;
  tone: IsoTone;
}

export interface SiteIsoScene {
  projectId: string;
  slabs: IsoFloorSlab[];
  blocks: IsoBlock[];
  arcs: IsoArc[];
}

export const FLOOR_STEP_Z = 82;
export const SLAB_THICKNESS = 8;

export function levelRank(level: string): number {
  const low = level.toLowerCase();
  if (low.includes("b1") || low.includes("basement")) return 0;
  if (low.includes("yard") || low.includes("ground") || low.includes("gate") || low.includes("warehouse")) return 1;
  if (low.includes("roof") || low.includes("penthouse")) return 5;
  const m = /(\d+)/.exec(low);
  if (m?.[1]) return Math.min(4, Math.max(1, Number.parseInt(m[1], 10)));
  return 2;
}

function normalizePin(pinX: number, pinY: number): { wx: number; wy: number } {
  const wx = ((pinX / 800) - 0.5) * 280;
  const wy = ((pinY / 450) - 0.5) * 180;
  return { wx, wy };
}

function toneFromVerdict(verdict: string): IsoTone {
  if (
    verdict === "WRONG_LOCATION_CRITICAL" ||
    verdict === "SHORT_SHIPMENT_HOLD" ||
    verdict === "SPEC_MISMATCH" ||
    verdict === "WRONG_ITEM_HOLD"
  ) {
    return "hold";
  }
  if (verdict === "VERIFIED_MATCH" || verdict === "DELIVERY_COMPLETE" || verdict === "LOCATED") {
    return "verified";
  }
  return "warn";
}

export function buildSiteIsoScene(
  projectId: string,
  overview: ProjectOverview | null,
  result: SiteLensResponse | null
): SiteIsoScene {
  const zones: DrawingZone[] = overview?.zones ?? [];
  const poLines = overview?.po_lines ?? [];
  const entity = result?.matched_entities[0];

  // Fallback synthetic zone slabs if overview is still loading so 3D view never blanks
  const effectiveZones: DrawingZone[] =
    zones.length > 0
      ? zones
      : [
          {
            zone_id: String(entity?.observed_zone ?? "OBS-ZONE"),
            name: "Observed Location",
            level: "Level 3",
            sheet: "M-301",
            rev: "Rev 1",
            grid: "B3",
            svg_file: "M-301.svg",
            pin_x: 260,
            pin_y: 240,
          },
          {
            zone_id: String(entity?.expected_zone ?? "EXP-ZONE"),
            name: "Specified Location",
            level: "Level 4",
            sheet: "M-401",
            rev: "Rev 1",
            grid: "C4",
            svg_file: "M-401.svg",
            pin_x: 540,
            pin_y: 175,
          },
        ];

  const uniqueLevels = Array.from(new Set(effectiveZones.map((z) => z.level))).sort(
    (a, b) => levelRank(a) - levelRank(b)
  );
  const levelToZ = new Map<string, number>();
  const slabs: IsoFloorSlab[] = uniqueLevels.map((lvl, idx) => {
    const zBase = idx * FLOOR_STEP_Z;
    levelToZ.set(lvl, zBase);
    return {
      level: lvl,
      tierIndex: idx,
      zBase,
      thickness: SLAB_THICKNESS,
      cx: 0,
      cy: 0,
      hx: 185,
      hy: 120,
      zoneCount: effectiveZones.filter((z) => z.level === lvl).length,
    };
  });

  const zoneById = new Map<string, DrawingZone>();
  for (const z of effectiveZones) {
    zoneById.set(z.zone_id, z);
  }

  const blocks: IsoBlock[] = [];
  const arcs: IsoArc[] = [];
  const activeTone: IsoTone = result ? toneFromVerdict(result.verdict) : "neutral";

  // Extract active result highlights per workflow
  const obsZoneId = entity ? String(entity.observed_zone ?? entity.storage_zone_id ?? "") : "";
  const expZoneId = entity ? String(entity.expected_zone ?? entity.target_zone_id ?? "") : "";
  const matchedAssetTag = entity ? String(entity.asset_tag ?? "") : "";

  const walkZoneIds = new Set<string>();
  const candidateLabels: string[] = [];
  if (result?.tool === "process_site_walk_audio") {
    for (const m of result.matched_entities) {
      if (m.zone_id) walkZoneIds.add(String(m.zone_id));
      if (m.expected_zone_id) walkZoneIds.add(String(m.expected_zone_id));
    }
    for (const c of result.candidates) {
      if (c.zone_id) walkZoneIds.add(c.zone_id);
      candidateLabels.push(c.label.split(" ")[0] ?? c.entity_id);
    }
  }

  for (const z of effectiveZones) {
    const zBase = levelToZ.get(z.level) ?? 0;
    const { wx, wy } = normalizePin(z.pin_x || 400, z.pin_y || 225);

    let zoneTone: IsoTone = "neutral";
    let height = 20;
    let badge: string | undefined;

    if (result?.tool === "verify_site_equipment") {
      if (obsZoneId && z.zone_id === obsZoneId && expZoneId && expZoneId !== obsZoneId) {
        zoneTone = "hold";
        height = 38;
        badge = "FOUND HERE";
      } else if (expZoneId && z.zone_id === expZoneId && obsZoneId === expZoneId) {
        zoneTone = "verified";
        height = 36;
        badge = "VERIFIED";
      } else if (expZoneId && z.zone_id === expZoneId) {
        zoneTone = "target";
        height = 32;
        badge = "SPECIFIED";
      }
    } else if (result?.tool === "locate_material") {
      const hasStagedStorage = Boolean(entity?.storage_coords);
      if (hasStagedStorage && obsZoneId && z.zone_id === obsZoneId) {
        zoneTone = "warn";
        height = 36;
        badge = "STAGED RACK";
      } else if (expZoneId && z.zone_id === expZoneId) {
        zoneTone = "verified";
        height = 34;
        badge = "INSTALL SPOT";
      }
    } else if (result?.tool === "reconcile_gate_delivery") {
      if (z.zone_id.includes("GATE") || z.level.toLowerCase().includes("yard")) {
        zoneTone = activeTone;
        height = 38;
        badge = activeTone === "hold" ? "GATE SHORT" : "GATE OK";
      } else if (
        result.matched_entities.some((m) => String(m.expected_zone_id ?? "") === z.zone_id)
      ) {
        zoneTone = "target";
        height = 30;
        badge = "PO DEST";
      }
    } else if (result?.tool === "process_site_walk_audio") {
      if (walkZoneIds.has(z.zone_id)) {
        const isAmbiguousZone =
          candidateLabels.length > 1 && result.candidates.some((c) => c.zone_id === z.zone_id);
        zoneTone = isAmbiguousZone ? "warn" : "verified";
        height = 34;
        badge = isAmbiguousZone ? "AMBIGUOUS" : "MENTIONED";
      }
    }

    const blockId = `zone:${z.zone_id}`;
    blocks.push({
      id: blockId,
      label: z.zone_id,
      subtitle: `${z.name} (${z.sheet} · Grid ${z.grid})`,
      kind: "zone",
      level: z.level,
      zBase,
      height,
      wx,
      wy,
      hx: 30,
      hy: 22,
      tone: zoneTone,
      badge,
    });
  }

  // Add PO equipment / cargo prisms offset cleanly around their expected zones
  const seenZoneCounts = new Map<string, number>();
  for (const row of poLines.slice(0, 12)) {
    const tag = String(row.asset_tag ?? "");
    const zid = String(row.expected_zone_id ?? "");
    const z = zoneById.get(zid);
    if (!z || !tag) continue;
    const zBase = levelToZ.get(z.level) ?? 0;
    const { wx: zx, wy: zy } = normalizePin(z.pin_x || 400, z.pin_y || 225);
    const slot = seenZoneCounts.get(zid) ?? 0;
    seenZoneCounts.set(zid, slot + 1);
    const offsetX = (slot % 2 === 0 ? 1 : -1) * 44;
    const offsetY = slot >= 2 ? 28 : -20;

    let eqTone: IsoTone = "neutral";
    let eqHeight = 26;
    if (matchedAssetTag && tag === matchedAssetTag) {
      eqTone = activeTone;
      eqHeight = 46;
    } else if (
      result?.tool === "reconcile_gate_delivery" &&
      result.matched_entities.some((m) => String(m.asset_tag ?? "") === tag && Number(m.variance ?? 0) < 0)
    ) {
      eqTone = "hold";
      eqHeight = 42;
    } else if (candidateLabels.some((lbl) => lbl.startsWith(tag))) {
      eqTone = "warn";
      eqHeight = 40;
    }

    blocks.push({
      id: `eq:${tag}`,
      label: tag,
      subtitle: `${String(row.model ?? row.description ?? tag)} (${String(row.po_id ?? "")})`,
      kind: result?.tool === "reconcile_gate_delivery" ? "cargo" : "equipment",
      level: z.level,
      zBase,
      height: eqHeight,
      wx: zx + offsetX,
      wy: zy + offsetY,
      hx: 13,
      hy: 13,
      tone: eqTone,
    });
  }

  // Build spatial arcs linking observed -> expected, staged -> install, or gate -> PO dest
  if (result?.tool === "verify_site_equipment" && obsZoneId && expZoneId && obsZoneId !== expZoneId) {
    arcs.push({
      id: "arc-spatial-mismatch",
      fromBlockId: `zone:${obsZoneId}`,
      toBlockId: `zone:${expZoneId}`,
      label: `${obsZoneId} -> ${expZoneId}`,
      tone: "hold",
    });
  } else if (result?.tool === "locate_material" && obsZoneId && expZoneId && obsZoneId !== expZoneId) {
    arcs.push({
      id: "arc-locate-route",
      fromBlockId: `zone:${obsZoneId}`,
      toBlockId: `zone:${expZoneId}`,
      label: `Move to ${expZoneId}`,
      tone: "verified",
    });
  } else if (result?.tool === "reconcile_gate_delivery") {
    const gateBlock = blocks.find((b) => b.kind === "zone" && (b.badge === "GATE SHORT" || b.badge === "GATE OK"));
    const destBlock = blocks.find((b) => b.kind === "zone" && b.badge === "PO DEST");
    if (gateBlock && destBlock) {
      arcs.push({
        id: "arc-gate-dest",
        fromBlockId: gateBlock.id,
        toBlockId: destBlock.id,
        label: "Gate Delivery Route",
        tone: activeTone,
      });
    }
  }

  return { projectId, slabs, blocks, arcs };
}

export function sortBlocksForAzimuth(blocks: IsoBlock[], azimuth: Azimuth): Array<{
  block: IsoBlock;
  rx: number;
  ry: number;
  rhx: number;
  rhy: number;
  depth: number;
}> {
  const placed = blocks.map((block) => {
    const r = rotate(block.wx, block.wy, azimuth);
    const ext = rotateExtent(block.hx, block.hy, azimuth);
    return {
      block,
      rx: r.x,
      ry: r.y,
      rhx: ext.x,
      rhy: ext.y,
      // Floor elevation dominates vertical painter layering; horizontal depth resolves ties on same floor
      depth: block.zBase * 100 + depthOf(r.x, r.y, ext.x, ext.y),
    };
  });
  placed.sort((a, b) => a.depth - b.depth);
  return placed;
}
