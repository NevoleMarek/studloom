import type { Database } from "bun:sqlite";
import { type BaseplateSwatches, baseplateSwatches, effectivePaletteRgb } from "@lego-art/shared";
import { starterEntries } from "./starter";

export function catalogSwatches(db: Database | null) {
  const colors: BaseplateSwatches & Record<number, string> = baseplateSwatches();
  if (db) {
    const rows = db
      .query<{ color_id: number; rgb: string | null }, []>("SELECT color_id,rgb FROM colors")
      .all();
    for (const { color_id, rgb } of rows) {
      if (rgb !== null && /^[a-f\d]{6}$/iu.test(rgb)) {
        colors[color_id] = effectivePaletteRgb(color_id, rgb.toUpperCase());
      }
    }
  } else {
    for (const { color_id, rgb } of starterEntries) {
      if (rgb !== null) {
        colors[color_id] = rgb;
      }
    }
  }
  return colors;
}
