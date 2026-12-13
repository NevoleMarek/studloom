import {
  type FillStrategy,
  type MosaicCell,
  type MosaicPlacement,
  type MosaicResponse,
  PALETTE_REVISION,
  type TileCatalogEntry,
} from "@lego-art/shared";
import { getConfig } from "@api/app/config";
import type { Dimensions } from "./board";
import { GenerationError } from "./errors";
import { compareEntries } from "./palette";

interface SavedLayout extends Dimensions {
  baseplate_rgb: string;
  baseplate_size: 32 | 48 | null;
  baseplate_color_id: number | null;
  fill_strategy: FillStrategy;
  placements: readonly MosaicPlacement[];
}
function cover(cells: (MosaicCell | undefined)[], piece: MosaicPlacement, board: Dimensions) {
  if (
    piece.x < 0 ||
    piece.y < 0 ||
    piece.x + piece.width > board.width ||
    piece.y + piece.height > board.height
  ) {
    throw new GenerationError("Placement extends outside the baseplate.");
  }
  for (let row = piece.y; row < piece.y + piece.height; row += 1) {
    for (let column = piece.x; column < piece.x + piece.width; column += 1) {
      const index = row * board.width + column;
      if (cells[index]) {
        throw new GenerationError("Placements overlap.");
      }
      cells[index] = { p: piece.p, c: piece.c, placement_id: piece.id };
    }
  }
}
function owners(board: SavedLayout): MosaicCell[] {
  const cells = Array.from(
    { length: board.width * board.height },
    (): MosaicCell | undefined => undefined,
  );
  if (new Set(board.placements.map((piece) => piece.id)).size !== board.placements.length) {
    throw new GenerationError("Placement IDs must be unique.");
  }
  for (const piece of board.placements) {
    cover(cells, piece, board);
  }
  const filled = cells.filter((cell) => cell !== undefined);
  if (filled.length !== cells.length) {
    throw new GenerationError("Placements must cover every baseplate stud.");
  }
  return filled;
}
export function buildMosaicResponse(
  board: SavedLayout,
  entries: TileCatalogEntry[],
  assetBaseUrl?: string,
): MosaicResponse {
  const used = new Set(board.placements.map((piece) => `${piece.p}:${piece.c}`));
  return {
    ...board,
    id: crypto.randomUUID().replaceAll("-", ""),
    render_revision: `photo-placement-shapes-v4:${PALETTE_REVISION}`,
    coverage: "reserved-envelope",
    asset_base_url: (assetBaseUrl ?? getConfig().LEGO_ART_PUBLIC_ASSET_BASE_URL).replace(
      /\/+$/u,
      "",
    ),
    cells: owners(board),
    placements: [...board.placements],
    piece_count: board.placements.length,
    catalog_entries: entries
      .filter((entry) => used.has(`${entry.part_id}:${entry.color_id}`))
      .toSorted(compareEntries),
  };
}
