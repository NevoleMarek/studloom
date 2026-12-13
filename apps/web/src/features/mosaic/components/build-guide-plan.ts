import type { MosaicPlacement, MosaicResponse } from "../lib/mosaic-types";
import {
  batchGuide,
  compareShortSteps,
  MAX_GUIDE_STEP_TYPES,
  smallSteps,
} from "./build-guide-batches";
import { minimumGuideSteps } from "./build-guide-workload";
import { indexGuide, type GuideIndex, type Plate } from "./build-guide-index";
import {
  plateNames,
  type GuideBookOptions,
  type GuideBookStep,
  type GuideWindow,
  type GuideStep,
} from "./build-guide-region";

export { MAX_GUIDE_STEP_TYPES } from "./build-guide-batches";
export { guideDisplayOrder, guideInventory } from "./build-guide-inventory";
export {
  guideRegion,
  plateNames,
  type GuideRegion,
  type GuideStep,
  type GuideWindow,
  type GuideBookOptions,
  type GuideBookStep,
} from "./build-guide-region";

function finish<T>(work: Generator<void, T>): T {
  let next = work.next();
  while (!next.done) next = work.next();
  return next.value;
}
export function planBuildGuide(
  mosaic: MosaicResponse,
  start: { x: number; y: number },
): GuideStep[] {
  return finish(planBook(mosaic, start)).steps;
}

type GuideBook = { windows: GuideWindow[]; steps: GuideBookStep[] };

function* planBook(
  mosaic: MosaicResponse,
  start: { x: number; y: number },
): Generator<void, GuideBook> {
  const index = yield* indexGuide(mosaic, start);
  const windowBound = Math.ceil(index.plates.length / 2);
  const lowerBound =
    Math.max(
      minimumGuideSteps(index.order, MAX_GUIDE_STEP_TYPES),
      windowBound,
    ) + (windowBound > 1 ? windowBound : 0);
  const pages = (book: GuideBook) =>
    book.steps.length + (book.windows.length > 1 ? book.windows.length : 0);
  const prefer = (a: GuideBook, b: GuideBook) =>
    pages(a) - pages(b) || compareShortSteps(a.steps, b.steps);
  const optimal = (book: GuideBook) =>
    pages(book) === lowerBound && !smallSteps(book.steps);
  let best = yield* planWindows(index, start, "horizontal");
  if (optimal(best)) return best;
  const hasRows = index.plates.some((p) => p.row !== index.plates[0].row);
  const hasColumns = index.plates.some(
    (p) => p.column !== index.plates[0].column,
  );
  const pairedRows = best.windows.some((w) => w.region.height > index.size);
  if (hasRows && hasColumns) {
    const vertical = yield* planWindows(index, start, "vertical");
    if (prefer(vertical, best) < 0) best = vertical;
  }
  // Pairing vertically can alter later seam ownership. Also compare the
  // previous row-only destination policy when it could produce another book.
  if (pairedRows && !optimal(best)) {
    const rows = yield* planWindows(index, start, "rows");
    if (prefer(rows, best) < 0) best = rows;
  }
  return best;
}

function* planWindows(
  index: GuideIndex,
  start: { x: number; y: number },
  orientation: "horizontal" | "vertical" | "rows",
): Generator<void, GuideBook> {
  const { size, memberships, platePieces, rank } = index;
  const assigned = new Set<string>(),
    windows: GuideWindow[] = [],
    steps: GuideBookStep[] = [];
  const remaining = new Map(
    [...platePieces].map(([key, pieces]) => [key, pieces.length]),
  );
  let cursor = 0;
  while (assigned.size < index.order.length) {
    yield;
    while (assigned.has(index.order[cursor].id)) cursor++;
    const seed = index.order[cursor],
      required = memberships.get(seed.id)!;
    let chosen = required;
    if (required.length === 1) {
      const home = required[0];
      const candidates = index.plates
        .filter(
          (plate) =>
            Math.abs(plate.row - home.row) +
              Math.abs(plate.column - home.column) ===
              1 &&
            (orientation !== "rows" || plate.row === home.row) &&
            (remaining.get(plate.key) ?? 0) > 0,
        )
        .sort((a, b) => {
          const preferred = (plate: Plate) =>
            orientation === "vertical"
              ? plate.column === home.column
              : plate.row === home.row;
          const distance = (plate: Plate) =>
            Math.hypot(
              ((home.column + plate.column + 1) * size) / 2 - start.x,
              ((home.row + plate.row + 1) * size) / 2 - start.y,
            );
          return (
            Number(preferred(b)) - Number(preferred(a)) ||
            distance(a) - distance(b) ||
            a.row - b.row ||
            a.column - b.column
          );
        });
      if (candidates.length) chosen = [home, candidates[0]];
    }
    chosen = [...chosen].sort((a, b) => a.row - b.row || a.column - b.column);
    const keys = new Set(chosen.map((plate) => plate.key)),
      contextById = new Map<string, MosaicPlacement>();
    let work = 0;
    for (const plate of chosen)
      for (const piece of platePieces.get(plate.key)!) {
        contextById.set(piece.id, piece);
        if (++work % 512 === 0) yield;
      }
    const context = [...contextById.values()].sort(
      (a, b) => rank.get(a.id)! - rank.get(b.id)!,
    );
    const pieces: MosaicPlacement[] = [];
    // A four-plate window exists only to install the indivisible junction piece.
    for (const piece of required.length === 4 ? [seed] : context) {
      if (
        !assigned.has(piece.id) &&
        memberships.get(piece.id)!.every((plate) => keys.has(plate.key))
      )
        pieces.push(piece);
      if (++work % 512 === 0) yield;
    }
    if (!pieces.length || pieces[0].id !== seed.id)
      throw new Error(
        "Unsupported guide layout: no complete window for the next piece.",
      );
    const x = Math.min(...chosen.map((plate) => plate.column)) * size,
      y = Math.min(...chosen.map((plate) => plate.row)) * size;
    const region = {
      x,
      y,
      width: (Math.max(...chosen.map((plate) => plate.column)) + 1) * size - x,
      height: (Math.max(...chosen.map((plate) => plate.row)) + 1) * size - y,
    };
    const id = `window-${windows.length + 1}`;
    const batches = yield* batchGuide(index, pieces, assigned);
    // A seam piece outside this window can block an island; revisit it once
    // another destination has installed its connecting piece.
    const reached = batches.flatMap((step) => step.pieces);
    windows.push({
      id,
      region,
      plates: plateNames(region, size),
      pieces: reached,
      context,
    });
    for (const piece of reached) {
      assigned.add(piece.id);
      for (const plate of memberships.get(piece.id)!)
        remaining.set(plate.key, remaining.get(plate.key)! - 1);
      if (++work % 512 === 0) yield;
    }
    steps.push(...batches.map((step) => ({ ...step, windowId: id })));
  }
  const installed = new Set<string>();
  let checked = 0;
  for (const step of steps)
    for (const piece of step.pieces) {
      if (installed.has(piece.id))
        throw new Error("The guide contains duplicate placement work.");
      installed.add(piece.id);
      if (++checked % 512 === 0) yield;
    }
  if (
    installed.size !== index.order.length ||
    assigned.size !== installed.size ||
    steps[0]?.pieces[0]?.id !== index.order[0]?.id
  )
    throw new Error(
      "The guide does not cover every physical placement exactly once.",
    );
  return { windows, steps };
}

/** Each destination finishes its assigned work before entering the next one. */
export async function planBuildGuideBook(
  mosaic: MosaicResponse,
  start: { x: number; y: number },
  options: GuideBookOptions = {},
): Promise<GuideBook> {
  const work = planBook(mosaic, start);
  // Keep even small exports cancellable, then yield by elapsed time so a
  // large graph does not pay a timer delay for every indexing checkpoint.
  let lastYield = -Infinity;
  while (true) {
    options.signal?.throwIfAborted();
    if (options.yieldControl || performance.now() - lastYield >= 8) {
      await (options.yieldControl?.() ??
        new Promise<void>((resolve) => setTimeout(resolve, 0)));
      options.signal?.throwIfAborted();
      lastYield = performance.now();
    }
    const next = work.next();
    if (next.done) return next.value;
  }
}
