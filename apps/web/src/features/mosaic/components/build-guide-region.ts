import type { MosaicPlacement } from "../lib/mosaic-types";

export type GuideRegion = {
  x: number;
  y: number;
  width: number;
  height: number;
};
export type GuideStep = {
  pieces: MosaicPlacement[];
  region: GuideRegion;
  plates: string[];
};
export type GuideWindow = {
  id: string;
  region: GuideRegion;
  plates: string[];
  /** New work assigned exactly once. */
  pieces: MosaicPlacement[];
  /** All intersecting pieces, including continuing context. */
  context: MosaicPlacement[];
};
export type GuideBookStep = GuideStep & { windowId: string };
export type GuideBookOptions = {
  signal?: AbortSignal;
  yieldControl?: () => Promise<void>;
};
export function plateNames(piece: GuideRegion, size: number): string[] {
  const names: string[] = [];
  for (
    let row = Math.floor(piece.y / size);
    row <= Math.floor((piece.y + piece.height - 1) / size);
    row++
  )
    for (
      let column = Math.floor(piece.x / size);
      column <= Math.floor((piece.x + piece.width - 1) / size);
      column++
    )
      names.push(`${String.fromCharCode(65 + row)}${column + 1}`);
  return names;
}

export function guideRegion(pieces: GuideRegion[]): GuideRegion {
  let x = Infinity,
    y = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const piece of pieces) {
    x = Math.min(x, piece.x);
    y = Math.min(y, piece.y);
    right = Math.max(right, piece.x + piece.width);
    bottom = Math.max(bottom, piece.y + piece.height);
  }
  return { x, y, width: right - x, height: bottom - y };
}
