import type { MosaicPlacement, MosaicResponse } from "@lego-art/shared";

export function demoMosaic(assetBaseUrl: string): MosaicResponse {
  const width = 16;
  const placements = Array.from({ length: width * width }, (_unused, index): MosaicPlacement => {
    const column = index % width;
    const row = Math.floor(index / width);
    return {
      id: String(index),
      p: "3070b",
      c: ((Math.floor(column / 2) + Math.floor(row / 2)) % 2) * 4,
      x: column,
      y: row,
      width: 1,
      height: 1,
      rotation: 0,
      z: 0,
      height_ldu: 8,
      top_connection: "flat",
    };
  });
  return {
    id: "demo",
    width,
    height: width,
    render_revision: "2026-03-23-demo",
    asset_base_url: assetBaseUrl,
    baseplate_size: null,
    baseplate_color_id: null,
    baseplate_rgb: "F4F4F5",
    fill_strategy: "balanced",
    coverage: "reserved-envelope",
    cells: placements.map((placement) => ({
      p: placement.p,
      c: placement.c,
      placement_id: placement.id,
    })),
    placements,
    catalog_entries: [],
    piece_count: placements.length,
  };
}
