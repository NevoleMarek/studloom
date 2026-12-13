import { z } from "zod";
import type { ExtraPieceQuantity } from "./bricklink";
import type { MosaicPlacement } from "./mosaic";

export const buyingListRowSchema = z.object({
  part_id: z.string(),
  color_id: z.int(),
  quantity: z.int().positive(),
});

export const buyingListResponseSchema = z.object({
  total_pieces: z.int().nonnegative(),
  rows: z.array(buyingListRowSchema),
});

export type BuyingListResponse = z.infer<typeof buyingListResponseSchema>;
type Row = z.infer<typeof buyingListRowSchema>;
const partOrder = new Intl.Collator("en", { numeric: true });

function compareBuyingListRows(left: Row, right: Row) {
  return partOrder.compare(left.part_id, right.part_id) || left.color_id - right.color_id;
}

export function buildBuyingList(
  placements: readonly Pick<MosaicPlacement, "p" | "c">[],
  { extras = [] }: { extras?: readonly ExtraPieceQuantity[] } = {},
): BuyingListResponse {
  const quantities = new Map<string, Row>();
  let total = 0;
  function add(part_id: string, color_id: number, quantity: number) {
    const key = `${part_id}:${color_id}`;
    const existing = quantities.get(key);
    if (existing) {
      existing.quantity += quantity;
    } else {
      quantities.set(key, { part_id, color_id, quantity });
    }
    total += quantity;
  }
  for (const piece of placements) {
    add(piece.p, piece.c, 1);
  }
  for (const extra of extras) {
    add(extra.part_id, extra.color_id, extra.quantity);
  }
  return { total_pieces: total, rows: [...quantities.values()].toSorted(compareBuyingListRows) };
}
