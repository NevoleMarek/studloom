import { z } from "zod";
import {
  type TileCatalogEntry,
  effectivePaletteRgb,
  tileCatalogEntrySchema,
} from "@lego-art/shared";

export interface PartRow {
  part_id: string;
  part_name: string;
  category_id: number;
  category_name: string;
  geometry: string;
}
export interface EntryRow extends PartRow {
  color_id: number;
  color_name: string;
  rgb: string | null;
  ldraw_color_id: number | null;
  first_year: number | null;
  last_year: number | null;
  element_evidence: number;
  inventory_evidence: number;
  element_ids: string;
}
const object = z.record(z.string(), z.unknown());
const appearances = z.record(z.string(), object);
const ids = z.array(z.string());

export function geometry(row: Pick<PartRow, "geometry">) {
  return object.parse(JSON.parse(row.geometry));
}

export function appearance(data: Record<string, unknown>, color: number) {
  return appearances.parse(data.artwork_by_color ?? {})[String(color)];
}

function pairGeometry(row: EntryRow) {
  const data = geometry(row);
  const face = appearance(data, row.color_id);
  if (face) {
    face.image_url = `/v1/catalog/artwork/${String(face.image_sha256)}/${encodeURIComponent(row.part_id)}/${row.color_id}.png`;
  } else if (data.decorated === true && data.placement_compatibility === "supported") {
    const reason = "Artwork is unavailable for this observed base color";
    Object.assign(data, {
      placement_compatibility: "unsupported",
      placement_reason: reason,
      artwork_reason: reason,
    });
  }
  if (data.placement_compatibility === "supported" && !/^[\dA-Fa-f]{6}$/u.test(row.rgb ?? "")) {
    data.placement_compatibility = "unsupported";
    data.placement_reason = "No usable RGB color for image mapping";
  }
  return { ...data, artwork: face ?? null };
}
export function entry(row: EntryRow): TileCatalogEntry {
  const elementIds = ids.parse(JSON.parse(row.element_ids));
  return tileCatalogEntrySchema.parse({
    ...pairGeometry(row),
    part_id: row.part_id,
    color_id: row.color_id,
    part_name: row.part_name,
    color_name: row.color_name,
    rgb: row.rgb === null ? null : effectivePaletteRgb(row.color_id, row.rgb),
    ldraw_color_id: row.ldraw_color_id,
    category_id: row.category_id,
    category_name: row.category_name,
    element_ids: elementIds,
    element_id: elementIds[0] ?? null,
    observed_first_year: row.first_year,
    observed_last_year: row.last_year,
    evidence: [
      ...(row.element_evidence ? ["elements"] : []),
      ...(row.inventory_evidence ? ["inventory_parts"] : []),
    ],
  });
}
