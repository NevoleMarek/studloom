import type {
  MosaicPlacement,
  MosaicResponse,
  TileCatalogEntry,
} from "../lib/mosaic-types";

import { meshFor, type Mesh, type GeometryEntry } from "./isometric-mesh";
import {
  emptyBounds,
  include,
  project,
  type Projection,
  type Bounds,
} from "./isometric-projection";

export { type Edge, pieceSurfaceBoundary } from "./isometric-mesh";
export {
  GUIDE_ANGLE_DEGREES,
  GUIDE_COS,
  GUIDE_SIN,
  fitIsometric,
  project,
  type Bounds,
  type Projection,
} from "./isometric-projection";
export { rasterizeIsometric, type Texture } from "./isometric-raster";

type Instance = {
  mesh: Mesh;
  x: number;
  y: number;
  depth: number;
  color: [number, number, number];
  owner: number;
  artwork?: string;
};
export type IsometricScene = {
  instances: Instance[];
  bounds: Bounds;
  projection?: Projection;
  shadeRims?: boolean;
  outlinePieces?: boolean;
};
function color(rgb: string | null | undefined): [number, number, number] {
  const hex = /^[\da-f]{6}$/i.test(rgb ?? "") ? rgb! : "a1a1aa";
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
}
export function buildIsometricScene(
  mosaic: MosaicResponse,
  catalog: Map<string, TileCatalogEntry>,
  options: { projection?: Projection; omitBase?: boolean } = {},
): IsometricScene {
  const projection = options.projection ?? "isometric";
  const bounds = emptyBounds();
  const templates = new Map<string, Mesh>();
  const instances: Instance[] = [];
  function add(
    piece: MosaicPlacement,
    entry: GeometryEntry | undefined,
    owner: number,
  ) {
    const key = `${piece.p}:${piece.c}:${piece.width}:${piece.height}:${piece.rotation}:${piece.height_ldu}:${piece.top_connection}`;
    let mesh = templates.get(key);
    if (!mesh) {
      mesh = meshFor(piece, entry, projection);
      templates.set(key, mesh);
    }
    const offset = project(piece.x, piece.y, piece.z / 20, projection);
    include(bounds, mesh.bounds.minX + offset.x, mesh.bounds.minY + offset.y);
    include(bounds, mesh.bounds.maxX + offset.x, mesh.bounds.maxY + offset.y);
    instances.push({
      mesh,
      x: offset.x,
      y: offset.y,
      depth: offset.depth,
      owner,
      color: color(entry?.rgb),
      artwork: entry?.artwork?.image_url,
    });
  }
  if (!options.omitBase) {
    add(
      {
        id: "base",
        p: "base",
        c: -1,
        x: 0,
        y: 0,
        z: -4,
        width: mosaic.width,
        height: mosaic.height,
        rotation: 0,
        height_ldu: 4,
        top_connection: "flat",
      },
      { rgb: mosaic.baseplate_rgb },
      0,
    );
    const base = instances[0];
    const size = mosaic.baseplate_size;
    if (size) {
      for (let x = size; x < mosaic.width; x += size)
        base.mesh.edges.push([
          { x, y: 0, z: 0.201, u: 0, v: 0 },
          { x, y: mosaic.height, z: 0.201, u: 0, v: 0 },
        ]);
      for (let y = size; y < mosaic.height; y += size)
        base.mesh.edges.push([
          { x: 0, y, z: 0.201, u: 0, v: 0 },
          { x: mosaic.width, y, z: 0.201, u: 0, v: 0 },
        ]);
    }
  }
  mosaic.placements.forEach((piece, i) =>
    add(piece, catalog.get(`${piece.p}:${piece.c}`), i + 1),
  );
  // Padding includes geometry (height and studs), not just the footprint diamond.
  const padding = Math.max(0.5, (bounds.maxX - bounds.minX) * 0.025);
  return {
    instances,
    projection,
    bounds: {
      minX: bounds.minX - padding,
      maxX: bounds.maxX + padding,
      minY: bounds.minY - padding,
      maxY: bounds.maxY + padding,
    },
  };
}
