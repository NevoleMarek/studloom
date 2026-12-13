import type { BrickFamily } from "@lego-art/shared";

export { FAMILY_LABELS } from "@lego-art/shared";
export const CATEGORY_FAMILIES: Record<number, BrickFamily> = {
  11: "bricks",
  20: "round-bricks",
  5: "modified-bricks",
  6: "modified-bricks",
  14: "plates",
  21: "round-plates",
  9: "modified-plates",
  49: "modified-plates",
  19: "tiles",
  67: "round-tiles",
  15: "modified-tiles",
  3: "slopes",
  37: "curved-slopes",
};
export const FAMILY_EXCEPTIONS: Record<string, BrickFamily> = {
  "2357": "modified-bricks",
  "702": "modified-bricks",
  "15397": "modified-plates",
  "2420": "modified-plates",
  "2639": "modified-plates",
  "73831": "modified-plates",
  "77844": "modified-plates",
  "14719": "modified-tiles",
};
export function brickFamily(
  partId: string,
  categoryId: number | null | undefined,
): BrickFamily | null {
  if (Object.hasOwn(FAMILY_EXCEPTIONS, partId)) {
    return FAMILY_EXCEPTIONS[partId] ?? null;
  }
  return CATEGORY_FAMILIES[categoryId ?? -1] ?? null;
}
