import type { MosaicPlacement, TileCatalogEntry } from "../lib/mosaic-types";
import { pieceSurfaceBoundary, type Edge } from "./isometric-geometry";

const EPSILON = 1e-7;
type Vertex = Edge[0];
const cross = (ax: number, ay: number, bx: number, by: number) =>
  ax * by - ay * bx;
const interpolate = (a: Vertex, b: Vertex, t: number): Vertex => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
  u: 0,
  v: 0,
});
const key = (v: Vertex) => `${v.x.toFixed(7)}:${v.y.toFixed(7)}`;

/** Union boundary of the new physical shapes, retaining holes and actual surface heights. */
export function currentPieceContour(
  pieces: MosaicPlacement[],
  catalog: Map<string, TileCatalogEntry>,
): Edge[] {
  const edges = pieces.flatMap((piece) => {
    const entry = catalog.get(`${piece.p}:${piece.c}`);
    if (!entry) throw new Error(`Missing catalog geometry for ${piece.p}.`);
    return pieceSurfaceBoundary(piece, entry);
  });
  // Only an endpoint inside an edge can split it. Index those endpoints by stud.
  const endpoints = new Map<string, Edge[]>();
  for (const edge of edges) {
    let previousCell: string | undefined;
    for (const p of edge) {
      const cell = `${Math.floor(p.x)}:${Math.floor(p.y)}`;
      if (cell === previousCell) continue;
      previousCell = cell;
      const bucket = endpoints.get(cell);
      if (bucket) bucket.push(edge);
      else endpoints.set(cell, [edge]);
    }
  }
  const segments = new Map<string, Edge[]>();
  for (const [a, b] of edges) {
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    if (length < EPSILON) continue;
    const cuts = new Set([0, 1]);
    // The cross-product tolerance permits a perpendicular offset of EPSILON / |ab|.
    const padding = EPSILON / Math.sqrt(length);
    const x0 = Math.floor(Math.min(a.x, b.x) - padding);
    const x1 = Math.floor(Math.max(a.x, b.x) + padding);
    const y0 = Math.floor(Math.min(a.y, b.y) - padding);
    const y1 = Math.floor(Math.max(a.y, b.y) + padding);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (const [c, d] of endpoints.get(`${x}:${y}`) ?? []) {
          if (
            Math.abs(cross(dx, dy, c.x - a.x, c.y - a.y)) > EPSILON ||
            Math.abs(cross(dx, dy, d.x - a.x, d.y - a.y)) > EPSILON
          )
            continue;
          for (const p of [c, d]) {
            const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / length;
            if (t > EPSILON && t < 1 - EPSILON) cuts.add(t);
          }
        }
    const values = [...cuts].sort((x, y) => x - y);
    for (let i = 0; i < values.length - 1; i++) {
      const p = interpolate(a, b, values[i]),
        q = interpolate(a, b, values[i + 1]);
      const id = [key(p), key(q)].sort().join("/");
      const shared = segments.get(id);
      if (shared) shared.push([p, q]);
      else segments.set(id, [[p, q]]);
    }
  }
  const result = [...segments.values()]
    .filter((edges) => edges.length === 1)
    .map((edges) => edges[0]);
  // Join exposed boundaries at height changes rather than leaving disconnected red ends.
  const vertices = new Map<string, Vertex[]>();
  for (const edge of result)
    for (const p of edge) {
      const existing = vertices.get(key(p));
      if (existing) existing.push(p);
      else vertices.set(key(p), [p]);
    }
  for (const points of vertices.values()) {
    const heights = [...points].sort((a, b) => a.z - b.z);
    if (heights.length > 1 && heights.at(-1)!.z - heights[0].z > EPSILON)
      result.push([heights[0], heights.at(-1)!]);
  }
  return result;
}

export const INVENTORY_COLUMNS = 10;
const INVENTORY_CAPACITY = INVENTORY_COLUMNS * 6;

function romanPage(page: number) {
  let numeral = "";
  for (const [value, symbol] of [
    [1000, "M"],
    [900, "CM"],
    [500, "D"],
    [400, "CD"],
    [100, "C"],
    [90, "XC"],
    [50, "L"],
    [40, "XL"],
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ] as const) {
    while (page >= value) {
      numeral += symbol;
      page -= value;
    }
  }
  return numeral;
}

export function inventoryPages<T>(title: "Parts" | "Extra pieces", rows: T[]) {
  const pages: { title: string; rows: T[] }[] = [];
  for (let offset = 0; offset < rows.length; offset += INVENTORY_CAPACITY) {
    const section = title === "Parts" ? "Part" : title;
    const number = pages.length + 1;
    pages.push({
      title:
        rows.length <= INVENTORY_CAPACITY
          ? title
          : `${section} ${romanPage(number)}`,
      rows: rows.slice(offset, offset + INVENTORY_CAPACITY),
    });
  }
  return pages;
}

/** Fit the whole silhouette in its print box, preserving the thumbnail aspect. */
export function fitGuideThumbnail(
  aspect: number,
  maxWidth: number,
  maxHeight: number,
) {
  const width = Math.min(maxWidth, aspect * maxHeight);
  return { width, height: width / aspect };
}
