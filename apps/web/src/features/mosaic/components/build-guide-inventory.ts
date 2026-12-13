import { catalogColorRanks, type CatalogColor } from "../lib/color-order";
import type { MosaicPlacement } from "../lib/mosaic-types";

const partNumbers = new Intl.Collator("en", { numeric: true });

/** Rank exact part/color pairs once so every scope of the PDF shares the same order. */
export function guideDisplayOrder(
  pieces: Iterable<MosaicPlacement>,
  catalog: Iterable<CatalogColor>,
) {
  const ranks = catalogColorRanks(catalog);
  const sorted = [...pieces].sort((a, b) => {
    return (
      (ranks.get(a.c) ?? ranks.size) - (ranks.get(b.c) ?? ranks.size) ||
      a.c - b.c ||
      a.width * a.height - b.width * b.height ||
      Math.min(a.width, a.height) - Math.min(b.width, b.height) ||
      partNumbers.compare(a.p, b.p) ||
      a.p.localeCompare(b.p, "en")
    );
  });
  return new Map(sorted.map((piece, rank) => [`${piece.p}:${piece.c}`, rank]));
}

export function guideInventory(
  pieces: MosaicPlacement[],
  displayOrder?: ReadonlyMap<string, number>,
) {
  const rows = new Map<
    string,
    { key: string; part: string; color: number; quantity: number }
  >();
  for (const piece of pieces) {
    const key = `${piece.p}:${piece.c}`,
      row = rows.get(key);
    if (row) row.quantity++;
    else rows.set(key, { key, part: piece.p, color: piece.c, quantity: 1 });
  }
  // Each scope is a subset of the mosaic used to rank every part/color pair.
  return [...rows.values()].sort((a, b) =>
    displayOrder
      ? displayOrder.get(a.key)! - displayOrder.get(b.key)!
      : a.part.localeCompare(b.part, undefined, { numeric: true }) ||
        a.color - b.color,
  );
}
