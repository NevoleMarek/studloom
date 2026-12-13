import type { Bounds, LDrawGeometry, Point } from "./ldraw";
import { REGULAR_PARTS, type RegularPart, type TileCatalogEntry } from "@lego-art/shared";
import { SHAPE_PARTS, type ShapePart } from "./shape-contracts";

export { discoverKeywordMappings } from "./keyword-mappings";

function measured(bounds: Bounds, reviewed: boolean): Partial<TileCatalogEntry> {
  const [lower, upper] = bounds;
  const extent = (axis: 0 | 1 | 2) => Number((upper[axis] - lower[axis]).toFixed(6));
  const bbox: Point = [extent(0), extent(1), extent(2)];
  const longest = Math.max(bbox[0], bbox[2]);
  const fits =
    longest <= 80.000001 ||
    (reviewed && Math.min(bbox[0], bbox[2]) <= 40.000001 && longest <= 240.000001);
  return {
    geometry_status: fits ? "verified" : "exceeds-envelope",
    geometry_reason: fits ? null : "Horizontal envelope exceeds its reviewed size limit",
    geometry_bbox_ldu: bbox,
    geometry_bounds_ldu: bounds,
    geometry_orientation: "ldraw-upright-negative-y-up; yaw 0/90/180/270",
    placement_compatibility: "unsupported",
  };
}

function matchesFootprint(bbox: Point, part: RegularPart, shape?: ShapePart) {
  const width =
    shape === undefined ? part.width : Math.max(...shape.profile.outline.map((point) => point[0]));
  const depth =
    shape === undefined ? part.depth : Math.max(...shape.profile.outline.map((point) => point[1]));
  return (
    Math.abs(Math.min(width, depth) * 20 - Math.min(bbox[0], bbox[2])) <= 0.1 &&
    Math.abs(Math.max(width, depth) * 20 - Math.max(bbox[0], bbox[2])) <= 0.1
  );
}
function reviewedPlacement(
  entry: Partial<TileCatalogEntry>,
  part: RegularPart,
  shape?: ShapePart,
): Partial<TileCatalogEntry> {
  if (part.ldraw_id !== entry.ldraw_part_id) {
    return {
      ...entry,
      geometry_status: "review",
      geometry_reason: "Regular model mapping overridden",
    };
  }
  if (entry.geometry_status !== "verified" || !entry.geometry_bbox_ldu) {
    return entry;
  }
  if (!matchesFootprint(entry.geometry_bbox_ldu, part, shape)) {
    return { ...entry, geometry_status: "review", geometry_reason: "Mapping footprint mismatch" };
  }
  return {
    ...entry,
    dimensions_studs: [part.width, part.depth],
    height_ldu: part.height,
    placement_compatibility: "supported",
    placement_reason: null,
    bottom_connection: "stud",
    top_connection: part.top_connection,
    ...(shape === undefined ? {} : { shape_profile: shape.profile }),
  };
}
function mappedModel(partId: string, mapping: Record<string, string>, part?: RegularPart) {
  const override = Object.hasOwn(mapping, partId) ? mapping[partId] : null;
  return (override === "" ? null : override) ?? part?.ldraw_id ?? null;
}
export async function classifyGeometry(
  partId: string,
  library: LDrawGeometry | null,
  mapping: Record<string, string>,
): Promise<Partial<TileCatalogEntry>> {
  const shape = SHAPE_PARTS[partId];
  const part = REGULAR_PARTS[partId] ?? shape;
  const model = mappedModel(partId, mapping, part);
  const result: Partial<TileCatalogEntry> = {
    ldraw_part_id: model,
    geometry_status: "unknown",
    geometry_reason: model === null ? "No explicit LDraw mapping" : "LDraw library not supplied",
    placement_compatibility: "review",
    placement_reason: "No verified rectangular footprint and attachment contract",
  };
  if (model === null || library === null) {
    return result;
  }
  try {
    const entry = { ...result, ...measured(await library.bounds(model), part?.ldraw_id === model) };
    return part === undefined ? entry : reviewedPlacement(entry, part, shape);
  } catch (error) {
    return {
      ...result,
      geometry_status: "review",
      geometry_reason: error instanceof Error ? error.message : String(error),
    };
  }
}
