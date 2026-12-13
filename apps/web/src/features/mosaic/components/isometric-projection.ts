export type Projection = "isometric" | "guide";
export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };
export const GUIDE_ANGLE_DEGREES = 22.5;
const guideAngle = (GUIDE_ANGLE_DEGREES * Math.PI) / 180;
export const GUIDE_COS = Math.cos(guideAngle);
export const GUIDE_SIN = Math.sin(guideAngle);
const COS = Math.sqrt(3) / 2;

/** Orthographic camera looking down the (1, 1, 1) diagonal. Z is in studs. */
export function project(
  x: number,
  y: number,
  z: number,
  projection: Projection = "isometric",
) {
  if (projection === "guide") {
    return {
      x,
      y: y * GUIDE_COS - z * GUIDE_SIN,
      depth: y * GUIDE_SIN + z * GUIDE_COS,
    };
  }
  return { x: (x - y) * COS, y: (x + y) / 2 - z, depth: x + y + z };
}

export function emptyBounds(): Bounds {
  return { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
}

export function include(bounds: Bounds, x: number, y: number) {
  bounds.minX = Math.min(bounds.minX, x);
  bounds.maxX = Math.max(bounds.maxX, x);
  bounds.minY = Math.min(bounds.minY, y);
  bounds.maxY = Math.max(bounds.maxY, y);
}

export function fitIsometric(bounds: Bounds, width: number, height: number) {
  const scale = Math.min(
    width / (bounds.maxX - bounds.minX),
    height / (bounds.maxY - bounds.minY),
  );
  return {
    scale,
    x: (width - (bounds.maxX + bounds.minX) * scale) / 2,
    y: (height - (bounds.maxY + bounds.minY) * scale) / 2,
  };
}
