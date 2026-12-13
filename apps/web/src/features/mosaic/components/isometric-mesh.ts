import type { MosaicPlacement, TileCatalogEntry } from "../lib/mosaic-types";
import {
  emptyBounds,
  include,
  project,
  type Bounds,
  type Projection,
} from "./isometric-projection";

type Point = [number, number];
export type GeometryEntry = Partial<
  Pick<TileCatalogEntry, "rgb" | "artwork" | "shape_profile">
>;
export type Vertex = { x: number; y: number; z: number; u: number; v: number };
type Face = {
  vertices: [Vertex, Vertex, Vertex];
  shade: number;
  reflection: number;
  artwork: boolean;
};
export type Edge = [Vertex, Vertex];
export type Mesh = {
  faces: Face[];
  edges: Edge[];
  boundary: Edge[];
  bounds: Bounds;
};
/** Build canonical geometry once per shape, then instance it across the board. */
export function meshFor(
  piece: MosaicPlacement,
  entry?: GeometryEntry,
  projection: Projection = "isometric",
): Mesh {
  const quarter = piece.rotation === 90 || piece.rotation === 270;
  const w = quarter ? piece.height : piece.width;
  const h = quarter ? piece.width : piece.height;
  const profile = entry?.shape_profile;
  const contours: Point[][] = [
    profile?.outline ?? [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ],
    ...(profile?.holes ?? []),
  ];
  // Outer walls face away from the body; through-hole walls face into the opening.
  contours.forEach((contour, index) => {
    const area = contour.reduce((sum, point, i) => {
      const next = contour[(i + 1) % contour.length];
      return sum + point[0] * next[1] - next[0] * point[1];
    }, 0);
    if (area > 0 !== (index === 0)) contours[index] = [...contour].reverse();
  });
  const studs: Point[] =
    profile?.studs ??
    (piece.top_connection === "stud"
      ? Array.from({ length: w * h }, (_, i) => [
          (i % w) + 0.5,
          Math.floor(i / w) + 0.5,
        ])
      : []);
  const plateau = studs.length ? Math.min(...studs.map((p) => p[1])) - 0.5 : h;
  const riseEnd = Math.max(0.001, plateau);
  function elevation(y: number) {
    if (!profile || profile.surface === "flat") return piece.height_ldu / 20;
    const t = Math.max(0, Math.min(1, y / riseEnd));
    // A quarter-circle roof has a shallow high edge, unlike a linear roof slope.
    const rise = profile.surface === "curved" ? Math.sqrt(1 - (1 - t) ** 2) : t;
    const low = profile.low_height_ldu ?? 4;
    return (low + (piece.height_ldu - low) * rise) / 20;
  }
  function vertex(x: number, y: number, z = elevation(y)): Vertex {
    const [rx, ry] =
      piece.rotation === 90
        ? [piece.width - y, x]
        : piece.rotation === 180
          ? [piece.width - x, piece.height - y]
          : piece.rotation === 270
            ? [y, piece.height - x]
            : [x, y];
    return { x: rx, y: ry, z, u: x / w, v: y / h };
  }
  const faces: Face[] = [];
  const boundary: Edge[] = [];
  function triangle(a: Vertex, b: Vertex, c: Vertex, artwork = false) {
    const ax = b.x - a.x,
      ay = b.y - a.y,
      az = b.z - a.z;
    const bx = c.x - a.x,
      by = c.y - a.y,
      bz = c.z - a.z;
    let nx = ay * bz - az * by,
      ny = az * bx - ax * bz,
      nz = ax * by - ay * bx;
    const length = Math.hypot(nx, ny, nz);
    if (length < 1e-9) return;
    if (nz < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    const light = Math.max(0, (-nx * 0.3 - ny * 0.5 + nz * 0.81) / length);
    const shade =
      projection === "guide" ? 0.56 + 0.48 * light : 0.72 + 0.28 * light;
    // Reflected light makes changes in surface angle visible on black plastic.
    const reflection = projection === "guide" ? 16 * light ** 4 : 0;
    faces.push({ vertices: [a, b, c], shade, reflection, artwork });
  }
  function quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, artwork = false) {
    triangle(a, b, c, artwork);
    triangle(a, c, d, artwork);
  }
  // Horizontal trapezoid decomposition supports concave outlines and through-holes.
  // Every contour vertex is a strip boundary, so crossings cannot change within a strip.
  const levels = new Set(contours.flatMap((points) => points.map((p) => p[1])));
  if (profile?.surface !== "flat" && profile) {
    levels.add(riseEnd);
    if (profile.surface === "curved")
      for (let i = 1; i < 20; i++) levels.add((riseEnd * i) / 20);
  }
  const ys = [...levels].sort((a, b) => a - b);
  for (let i = 0; i < ys.length - 1; i++) {
    const y0 = ys[i],
      y1 = ys[i + 1],
      middle = (y0 + y1) / 2;
    const crossings: { at: number; x0: number; x1: number }[] = [];
    for (const contour of contours)
      for (let j = 0; j < contour.length; j++) {
        const a = contour[j],
          b = contour[(j + 1) % contour.length];
        if (middle <= Math.min(a[1], b[1]) || middle >= Math.max(a[1], b[1]))
          continue;
        const xAt = (y: number) =>
          a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]);
        crossings.push({ at: xAt(middle), x0: xAt(y0), x1: xAt(y1) });
      }
    crossings.sort((a, b) => a.at - b.at);
    for (let j = 0; j + 1 < crossings.length; j += 2) {
      const a = crossings[j],
        b = crossings[j + 1];
      quad(
        vertex(a.x0, y0),
        vertex(b.x0, y0),
        vertex(b.x1, y1),
        vertex(a.x1, y1),
        true,
      );
    }
  }
  for (const contour of contours)
    for (let i = 0; i < contour.length; i++) {
      const a = contour[i],
        b = contour[(i + 1) % contour.length];
      const cuts = [
        0,
        1,
        ...ys
          .filter((y) => y > Math.min(a[1], b[1]) && y < Math.max(a[1], b[1]))
          .map((y) => (y - a[1]) / (b[1] - a[1])),
      ].sort((x, y) => x - y);
      for (let j = 0; j < cuts.length - 1; j++) {
        const point = (t: number): Point => [
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t,
        ];
        const p = point(cuts[j]),
          q = point(cuts[j + 1]);
        const topA = vertex(...p),
          topB = vertex(...q);
        quad(vertex(...p, 0), vertex(...q, 0), topB, topA);
        boundary.push([topA, topB]);
      }
    }
  // Keep perimeter edges first so instruction diagrams can distinguish them from studs.
  const edges = [...boundary];
  for (const [x, y] of studs) {
    const bottom = elevation(y),
      top = bottom + 0.2;
    const segments = projection === "guide" ? 24 : 12;
    for (let i = 0; i < segments; i++) {
      const at = (index: number, z: number) =>
        vertex(
          x + 0.3 * Math.cos((index * 2 * Math.PI) / segments),
          y + 0.3 * Math.sin((index * 2 * Math.PI) / segments),
          z,
        );
      const a = at(i, top),
        b = at(i + 1, top);
      triangle(vertex(x, y, top), a, b);
      quad(at(i, bottom), at(i + 1, bottom), b, a);
      edges.push([a, b]);
    }
  }
  const bounds = emptyBounds();
  for (const face of faces)
    for (const v of face.vertices) {
      const p = project(v.x, v.y, v.z, projection);
      include(bounds, p.x, p.y);
    }
  return { faces, edges, boundary, bounds };
}

/** Verified physical top boundaries, including holes, rotated into board coordinates. */
export function pieceSurfaceBoundary(
  piece: MosaicPlacement,
  entry: TileCatalogEntry,
): Edge[] {
  return meshFor(piece, entry, "guide").boundary.map(
    (edge) =>
      edge.map((v) => ({
        ...v,
        x: v.x + piece.x,
        y: v.y + piece.y,
        z: v.z + piece.z / 20,
      })) as Edge,
  );
}
