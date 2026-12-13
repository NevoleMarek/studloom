import sharp from "sharp";
import { type TileCatalogEntry, tileCatalogEntrySchema } from "@lego-art/shared";

export function part(
  id: string,
  dimensions: [number, number],
  fields: Partial<TileCatalogEntry> = {},
) {
  return tileCatalogEntrySchema.parse({
    part_id: id,
    part_name: id,
    color_id: 0,
    color_name: "Black",
    rgb: "000000",
    dimensions_studs: dimensions,
    height_ldu: 8,
    bottom_connection: "stud",
    top_connection: "flat",
    placement_compatibility: "supported",
    ...fields,
  });
}
export function photo(width: number, height: number, samples: string[]) {
  return sharp(Buffer.from(samples.join(""), "hex"), { raw: { width, height, channels: 3 } });
}
export async function blackPhoto() {
  return photo(1, 1, ["000000"]).png().toBuffer();
}

export async function failureMessage(result: Promise<unknown>) {
  try {
    await result;
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
