import type { TileCatalogEntry } from "./mosaic-types";
import {
  check,
  record,
  pair,
  number,
  list,
  nullable,
  choice,
  string,
  int,
  RGB,
  boolean,
  families,
} from "./project-values";

function shape(value: unknown, dimensions: [number, number] | null) {
  const data = record(value);
  check(dimensions);
  function point(item: unknown): [number, number] {
    const [x, y] = pair(item, (n) => number(n, 0, 12));
    check(dimensions && x <= dimensions[0] && y <= dimensions[1]);
    return [x, y];
  }
  function polygon(item: unknown) {
    const points = list(item, 512, point);
    check(points.length >= 3);
    return points;
  }
  const surface = choice(data.surface, ["flat", "slope", "curved"] as const);
  const axis = nullable(data.slope_axis, (v) => choice(v, ["y"] as const));
  const lowHeight = nullable(data.low_height_ldu, (v) =>
    number(v, Number.MIN_VALUE, 1000),
  );
  check(surface === "flat" || (axis === "y" && lowHeight !== null));
  return {
    outline: polygon(data.outline),
    holes: list(data.holes, 32, polygon),
    studs: list(data.studs, 144, point),
    surface,
    slope_axis: axis,
    low_height_ldu: lowHeight,
  };
}
export type ProjectImages =
  | string[]
  | ((value: unknown, part: unknown, color: unknown) => string);
function artwork(
  value: unknown,
  images: ProjectImages,
  dimensions: [number, number] | null,
  part: unknown,
  color: unknown,
) {
  const data = record(value);
  let image_url: string;
  if (typeof images === "function")
    image_url = images(data.image_url, part, color);
  else {
    const ref = string(data.image_url, 20, /^artwork:\d+$/);
    image_url = images[int(Number(ref.slice(8)), 0, images.length - 1)];
  }
  const width = int(data.width, 1, 4);
  const height = int(data.height, 1, 4);
  check(dimensions && width === dimensions[0] && height === dimensions[1]);
  const sample_width = int(data.sample_width, width * 4, width * 4);
  const sample_height = int(data.sample_height, height * 4, height * 4);
  const samples = list(data.samples, sample_width * sample_height, (v) =>
    string(v, 6, RGB),
  );
  check(samples.length === sample_width * sample_height);
  return {
    image_url,
    width,
    height,
    sample_width,
    sample_height,
    samples,
    sources: list(data.sources, 512, (item) => {
      const s = record(item);
      return {
        path: string(s.path),
        sha256: string(s.sha256),
        author: string(s.author),
        license: string(s.license),
      };
    }),
    orientation: string(data.orientation),
    license: string(data.license),
  };
}
export const partId = (v: unknown) => string(v, 200, /^[\w.+-]+$/);
export function entry(value: unknown, images: ProjectImages): TileCatalogEntry {
  const data = record(value);
  const dimensions = nullable(data.dimensions_studs, (v) =>
    pair(v, (n) => int(n, 1, 12)),
  );
  return {
    part_id: partId(data.part_id),
    color_id: int(data.color_id),
    part_name: string(data.part_name),
    color_name: string(data.color_name),
    element_id: nullable(data.element_id, string),
    element_ids: list(data.element_ids, 2048, string),
    rgb: string(data.rgb, 6, RGB),
    ldraw_color_id: nullable(data.ldraw_color_id, int),
    category_id: nullable(data.category_id, int),
    category_name: nullable(data.category_name, string),
    dimensions_studs: dimensions,
    height_ldu: nullable(data.height_ldu, (v) => number(v, 0, 1000)),
    geometry_status: choice(data.geometry_status, [
      "unknown",
      "verified",
      "review",
      "exceeds-envelope",
    ] as const),
    geometry_reason: nullable(data.geometry_reason, string),
    placement_compatibility: choice(data.placement_compatibility, [
      "supported",
    ] as const),
    placement_reason: nullable(data.placement_reason, string),
    bottom_connection: nullable(data.bottom_connection, string),
    top_connection: nullable(data.top_connection, (v) =>
      choice(v, ["flat", "stud"] as const),
    ),
    artwork: nullable(data.artwork, (v) =>
      artwork(v, images, dimensions, data.part_id, data.color_id),
    ),
    shape_profile: nullable(data.shape_profile, (v) => shape(v, dimensions)),
    decorated: data.decorated === undefined ? false : boolean(data.decorated),
    brick_family: nullable(data.brick_family, (v) => choice(v, families)),
    artwork_reason: nullable(data.artwork_reason, string),
  };
}
export function catalogByKey(entries: TileCatalogEntry[]) {
  const result = new Map(entries.map((e) => [e.part_id + ":" + e.color_id, e]));
  check(result.size === entries.length);
  return result;
}
