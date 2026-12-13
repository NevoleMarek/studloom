import type { MosaicPlacement } from "../lib/mosaic-types";

/** Studs measure locating the footprint; each pickup adds two units of work. */
const MAX_GUIDE_PIECES = 64;
const MAX_GUIDE_STUDS = 192;
const MAX_GUIDE_WORK = 216;
export const TARGET_MIN_PIECES = 4;
export const TARGET_MIN_STUDS = 16;

function minimumWorkSteps(pieces: number, studs: number) {
  return Math.ceil(
    Math.max(
      pieces / MAX_GUIDE_PIECES,
      studs / MAX_GUIDE_STUDS,
      (studs + 2 * pieces) / MAX_GUIDE_WORK,
    ),
  );
}

export function fitsGuideStep(pieces: number, studs: number) {
  // Even an unusually large single piece must stay whole.
  return pieces === 1 || minimumWorkSteps(pieces, studs) <= 1;
}

export function underfilled(pieces: number, studs: number) {
  return pieces < TARGET_MIN_PIECES || studs < TARGET_MIN_STUDS;
}

// indexGuide validates every footprint against the cells owned by its placement.
export function footprint(piece: MosaicPlacement) {
  return piece.width * piece.height;
}

export function minimumGuideSteps(
  pieces: MosaicPlacement[],
  trayLimit: number,
) {
  let oversized = 0,
    studs = 0;
  const types = new Set<string>();
  for (const piece of pieces) {
    const count = footprint(piece);
    if (count > MAX_GUIDE_STUDS) oversized++;
    else {
      studs += count;
      types.add(`${piece.p}:${piece.c}`);
    }
  }
  return (
    oversized +
    Math.max(
      minimumWorkSteps(pieces.length - oversized, studs),
      Math.ceil(types.size / trayLimit),
    )
  );
}
