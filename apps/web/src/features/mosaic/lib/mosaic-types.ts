import type { BrickFamily, FillStrategy, MosaicCell } from "@lego-art/shared";

export type {
  BrickFamily,
  BrickLinkExport,
  DesignCatalogEntry,
  DesignCatalogResponse,
  FillStrategy,
  MosaicCell,
  ThemeCatalogResponse,
} from "@lego-art/shared";

// The editor also reads version-one project files that predate several API fields.
export type CollectionKey = "basic" | "printed" | `theme:${number}`;

export type PieceShapeProfile = {
  outline: [number, number][];
  holes: [number, number][][];
  studs: [number, number][];
  surface: "flat" | "slope" | "curved";
  slope_axis?: "y" | null;
  low_height_ldu?: number | null;
};

export type MosaicPlacement = {
  id: string;
  p: string;
  c: number;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: 0 | 90 | 180 | 270;
  z: number;
  height_ldu: number;
  top_connection: "stud" | "flat";
};

export type MosaicResponse = {
  color_swatches?: Record<string, string>;
  fill_strategy?: FillStrategy;
  baseplate_size?: 32 | 48 | null;
  baseplate_color_id?: number | null;
  baseplate_rgb: string;
  id: string;
  width: number;
  height: number;
  render_revision: string;
  asset_base_url: string;
  cells: MosaicCell[];
  placements: MosaicPlacement[];
  piece_count: number;
  catalog_entries: TileCatalogEntry[];
};

export type TileArtwork = {
  image_url: string;
  width: number;
  height: number;
  sample_width: number;
  sample_height: number;
  samples: string[];
  sources: { path: string; sha256: string; author: string; license: string }[];
  orientation: string;
  license: string;
};

export type TileCatalogEntry = {
  part_id: string;
  color_id: number;
  part_name: string;
  color_name: string;
  element_id: string | null;
  rgb: string | null;
  ldraw_color_id: number | null;
  element_ids: string[];
  category_id: number | null;
  category_name: string | null;
  dimensions_studs: [number, number] | null;
  height_ldu: number | null;
  geometry_status: "unknown" | "verified" | "review" | "exceeds-envelope";
  geometry_reason: string | null;
  placement_compatibility: "supported" | "unsupported" | "review";
  placement_reason: string | null;
  bottom_connection: string | null;
  top_connection: "flat" | "stud" | null;
  artwork?: TileArtwork | null;
  shape_profile?: PieceShapeProfile | null;
  decorated?: boolean;
  brick_family?: BrickFamily | null;
  artwork_reason?: string | null;
};

export type ExtraPiece = {
  entry: TileCatalogEntry;
  quantity: number;
};

export const MAX_EXTRA_QUANTITY = 99_999;

export function isExtraPieceEligible(entry: TileCatalogEntry): boolean {
  return (
    entry.placement_compatibility === "supported" &&
    entry.geometry_status === "verified" &&
    /^[\da-f]{6}$/i.test(entry.rgb ?? "") &&
    entry.dimensions_studs !== null &&
    entry.dimensions_studs.every(
      (size) => Number.isInteger(size) && size > 0,
    ) &&
    entry.height_ldu !== null &&
    entry.height_ldu > 0 &&
    (entry.top_connection === "flat" || entry.top_connection === "stud") &&
    (!entry.decorated || !!entry.artwork)
  );
}

export type TileCatalogResponse = {
  revision: string;
  entries: TileCatalogEntry[];
};

export type PartCatalogResponse = TileCatalogResponse & {
  families?: { key: BrickFamily; label: string; ready_count: number }[];
  sizes?: { key: string; ready_count: number }[];
  total: number;
  offset: number;
  limit: number;
};
