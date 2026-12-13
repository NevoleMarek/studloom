import type { ShapeProfile } from "./catalog";
import type { MosaicResponse } from "./mosaic";

export const SEAM_COVERAGE_TARGET = 0.5;

interface Footprint {
  dimensions_studs: [number, number] | null;
  shape_profile?: Pick<ShapeProfile, "outline" | "holes"> | null;
}

function twicePolygonArea(outline: ShapeProfile["outline"]) {
  let previous = outline.at(-1);
  let area = 0;
  for (const point of outline) {
    if (previous) {
      area += previous[0] * point[1] - point[0] * previous[1];
    }
    previous = point;
  }
  return Math.abs(area);
}

export function hasFullSeamFootprint({ dimensions_studs: size, shape_profile: shape }: Footprint) {
  if (!size) {
    return false;
  }
  // Catalog polygons lie inside the canonical envelope, so a solid full-area polygon fills it.
  return (
    !shape ||
    (shape.holes.length === 0 && twicePolygonArea(shape.outline) === 2 * size[0] * size[1])
  );
}

type CatalogFootprint = Footprint & { part_id: string; color_id: number };

type Grid = Pick<MosaicResponse, "width" | "height" | "cells"> & {
  baseplate_size?: number | null | undefined;
  catalog_entries?: CatalogFootprint[] | undefined;
};

function jointCounts(
  grid: Grid,
  size: number,
  crossedEdges: (start: number, along: number, across: number) => number,
) {
  const { width, height } = grid;
  const joints: number[] = [];
  for (let row = 0; row < height; row += size) {
    for (let column = 0; column < width; column += size) {
      const start = row * width + column;
      if (column > 0) {
        joints.push(crossedEdges(start, width, 1));
      }
      if (row > 0) {
        joints.push(crossedEdges(start, 1, width));
      }
    }
  }
  return joints;
}

function solidParts(entries: Iterable<CatalogFootprint>) {
  const eligible = new Set<string>();
  for (const entry of entries) {
    if (hasFullSeamFootprint(entry)) {
      eligible.add(`${entry.part_id}:${entry.color_id}`);
    }
  }
  return eligible;
}

export function seamCoverage(
  grid: Grid,
  entries: Iterable<CatalogFootprint> = grid.catalog_entries ?? [],
) {
  const { baseplate_size, width, height, cells } = grid;
  const size = baseplate_size ?? 0;
  if (size <= 0 || (width <= size && height <= size)) {
    return null;
  }
  const eligible = solidParts(entries);
  function crossedEdges(start: number, along: number, across: number) {
    let count = 0;
    for (let edge = 0; edge < size; edge += 1) {
      const index = start + edge * along;
      const cell = cells[index];
      if (
        cell &&
        cell.placement_id === cells[index - across]?.placement_id &&
        eligible.has(`${cell.p}:${cell.c}`)
      ) {
        count += 1;
      }
    }
    return count;
  }
  const joints = jointCounts(grid, size, crossedEdges);
  return {
    weakest: Math.min(...joints),
    length: size,
    belowTarget: joints.filter((count) => count < size * SEAM_COVERAGE_TARGET).length,
    total: joints.length,
  };
}
