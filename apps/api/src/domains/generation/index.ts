import type {
  FillStrategy,
  MosaicCrop,
  MosaicPlacement,
  PieceTypeMask,
  TileCatalogEntry,
} from "@lego-art/shared";
import type { Dimensions, Placed } from "./board";
import { GenerationError } from "./errors";
import { sampleImage } from "./images";
import { baseplateColor, candidates, validatePalette } from "./palette";
import { place } from "./placement";
import { PlacementSearchLimitError } from "./placement-search-limit";
import { buildMosaicResponse } from "./response";
import { counted, meanError, preferenceCost } from "./scoring";

import type { SearchOptions } from "./ranking";

export { validatePalette } from "./palette";
export { buildMosaicResponse } from "./response";
export interface GenerationOptions extends Dimensions {
  max_copies_per_part?: number | null | undefined;
  crop?: MosaicCrop | null | undefined;
  baseplate_rgb?: string | undefined;
  baseplate_size?: 32 | 48 | null | undefined;
  baseplate_color_id?: number | null | undefined;
  piece_type_mask?: PieceTypeMask | null | undefined;
  fill_strategy?: FillStrategy | undefined;
  asset_base_url?: string | undefined;
}
function searchConstraints(options: GenerationOptions) {
  const { width, height, piece_type_mask: paint } = options;
  if (paint && (paint.width !== width || paint.height !== height)) {
    throw new GenerationError("piece_type_mask dimensions must match the mosaic dimensions.");
  }
  const size = options.baseplate_size ?? null;
  return {
    width,
    height,
    cap: options.max_copies_per_part ?? null,
    mask: paint && /[123]/u.test(paint.cells) ? paint.cells : null,
    seam: size && Math.max(width, height) > size ? size : null,
  };
}
type Pool = ReturnType<typeof candidates>;
function balanced(pool: Pool, settings: SearchOptions) {
  try {
    return place(pool, { ...settings, strategy: "balanced" });
  } catch (error) {
    if (!(error instanceof PlacementSearchLimitError) || settings.seam === null) {
      throw error;
    }
    return place(pool, { ...settings, strategy: "balanced" }, null);
  }
}
function minimumCount(pool: Pool, settings: SearchOptions) {
  let largest = 1;
  for (const piece of pool) {
    largest = Math.max(largest, piece.width * piece.height);
  }
  const area = settings.width * settings.height;
  if (settings.strategy === "fewer_pieces") {
    return Math.ceil(area / largest);
  }
  return largest === 1 ? area : 0;
}
function preferred(pool: Pool, settings: SearchOptions) {
  const original = balanced(pool, settings);
  const count = counted(original.placements, settings.strategy);
  if (settings.strategy === "balanced" || count <= minimumCount(pool, settings)) {
    return original.placements;
  }
  try {
    const alternative = place(pool, settings);
    return counted(alternative.placements, settings.strategy) < count &&
      original.covered.every(
        (edges, index) => edges === 0 || (alternative.covered[index] ?? 0) > 0,
      ) &&
      meanError(alternative.placements, settings) <=
        meanError(original.placements, settings) + preferenceCost
      ? alternative.placements
      : original.placements;
  } catch (error) {
    if (error instanceof PlacementSearchLimitError) {
      return original.placements;
    }
    throw error;
  }
}
function placement({ piece, column, row }: Placed, index: number): MosaicPlacement {
  return {
    id: String(index),
    p: piece.entry.part_id,
    c: piece.entry.color_id,
    x: column,
    y: row,
    width: piece.width,
    height: piece.height,
    rotation: piece.rotation,
    z: 0,
    height_ldu: piece.entry.height_ldu,
    top_connection: piece.entry.top_connection,
  };
}

export async function generateMosaic(
  imageBytes: Uint8Array,
  options: GenerationOptions,
  entries: TileCatalogEntry[],
) {
  const constraints = searchConstraints(options);
  validatePalette(entries);
  const scale = entries.some((entry) => entry.artwork ?? entry.shape_profile) ? 4 : 1;
  const image = await sampleImage(
    imageBytes,
    { width: options.width * scale, height: options.height * scale },
    options.crop ?? null,
  );
  const base = options.baseplate_rgb ?? baseplateColor(options.baseplate_color_id ?? null);
  const pool = candidates(entries, {
    scale,
    base,
    capped: constraints.cap !== null,
    painted: constraints.mask !== null,
    seams: constraints.seam !== null,
  });
  const strategy = options.fill_strategy ?? "balanced";
  const layout = preferred(pool, {
    ...constraints,
    strategy,
    target: image,
    scale,
  });
  return buildMosaicResponse(
    {
      width: options.width,
      height: options.height,
      baseplate_size: options.baseplate_size ?? null,
      baseplate_color_id: options.baseplate_color_id ?? null,
      baseplate_rgb: base,
      fill_strategy: strategy,
      placements: layout.map((piece, index) => placement(piece, index)),
    },
    entries,
    options.asset_base_url,
  );
}
