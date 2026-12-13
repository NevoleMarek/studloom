import { readPatch, squaredError, template } from "./patch";
import type { Raster } from "./images";
import type { FillStrategy } from "@lego-art/shared";
import type { Anchor, Dimensions, Placed } from "./board";
import type { Candidate } from "./palette";

export const preferenceCost = 300;
export interface Preference extends Dimensions {
  strategy: FillStrategy;
  seam: number | null;
}
function seamCost(origin: number, span: number, remaining: number) {
  if (remaining <= 0) {
    return 0;
  }
  if (origin + span > remaining) {
    return -72;
  }
  return origin + span === remaining ? 24 : 0;
}
function nextSeam(origin: number, length: number, seam: number) {
  const next = (Math.floor(origin / seam) + 1) * seam;
  return next < length ? next : 0;
}
function piecePreference(strategy: FillStrategy, area: number) {
  if (strategy === "fewer_pieces") {
    return preferenceCost / area;
  }
  return strategy === "fewer_1x1_tiles" && area === 1 ? preferenceCost : 0;
}
export function adjustment(
  piece: Candidate,
  origin: Anchor,
  { strategy, seam, width, height }: Preference,
) {
  const result = piecePreference(strategy, piece.width * piece.height);
  if (seam !== null) {
    const horizontal = seamCost(origin.column, piece.width, nextSeam(origin.column, width, seam));
    const vertical = seamCost(origin.row, piece.height, nextSeam(origin.row, height, seam));
    return result + Math.max(-72, Math.min(24, horizontal + vertical));
  }
  return result;
}

export function counted(placements: Placed[], strategy: FillStrategy) {
  return strategy === "fewer_pieces"
    ? placements.length
    : placements.filter(({ piece }) => piece.width * piece.height === 1).length;
}

export function meanError(
  placements: Placed[],
  { scale, target }: { scale: number; target: Raster },
) {
  let error = 0;
  let samples = 0;
  for (const { piece, column, row } of placements) {
    const patch = readPatch(
      target,
      { column: column * scale, row: row * scale },
      { width: piece.width * scale, height: piece.height * scale },
    );
    samples += patch.pixels.length / 3;
    error += squaredError(patch, template(piece, 0, scale), Infinity);
  }
  return error / samples;
}
