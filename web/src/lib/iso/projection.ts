/**
 * Pure 2:1 ("game") isometric projection math adapted from Atlas.
 * Zero DOM dependencies so layout + depth sort stay deterministic and unit-tested.
 */

export const TILE_X = 0.5;
export const TILE_Y = 0.25;
export const Z_SCALE = 1;

export type Azimuth = 0 | 1 | 2 | 3;

export interface Point {
  x: number;
  y: number;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function rotate(x: number, y: number, azimuth: Azimuth): Point {
  switch (azimuth) {
    case 1:
      return { x: -y, y: x };
    case 2:
      return { x: -x, y: -y };
    case 3:
      return { x: y, y: -x };
    default:
      return { x, y };
  }
}

export function rotateExtent(hx: number, hy: number, azimuth: Azimuth): Point {
  return azimuth % 2 === 1 ? { x: hy, y: hx } : { x: hx, y: hy };
}

export function project(rx: number, ry: number, z = 0): Point {
  return {
    x: (rx - ry) * TILE_X,
    y: (rx + ry) * TILE_Y - z * Z_SCALE,
  };
}

export function depthOf(rx: number, ry: number, hx = 0, hy = 0): number {
  return rx + hx + (ry + hy);
}

/** Footprint diamond vertices in screen coordinates at height z: top, right, bottom, left. */
export function diamond(
  rx: number,
  ry: number,
  hx: number,
  hy: number,
  z: number
): [Point, Point, Point, Point] {
  return [
    project(rx - hx, ry - hy, z),
    project(rx + hx, ry - hy, z),
    project(rx + hx, ry + hy, z),
    project(rx - hx, ry + hy, z),
  ];
}

export interface BoxFaces {
  roof: Point[];
  right: Point[];
  left: Point[];
}

/** Three visible flat faces of an extruded isometric box from [zBase .. zBase + height]. */
export function boxFaces(
  rx: number,
  ry: number,
  hx: number,
  hy: number,
  height: number,
  zBase = 0
): BoxFaces {
  const lo = diamond(rx, ry, hx, hy, zBase);
  const hi = diamond(rx, ry, hx, hy, zBase + height);
  return {
    roof: hi,
    right: [hi[1], hi[2], lo[2], lo[1]],
    left: [hi[3], hi[2], lo[2], lo[3]],
  };
}

export function polygonPoints(pts: Point[]): string {
  return pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
}

export function boundsOf(pts: Point[]): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}
