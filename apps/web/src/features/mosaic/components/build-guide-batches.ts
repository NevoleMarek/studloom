import type { MosaicPlacement } from "../lib/mosaic-types";
import { balanceGuidePieces } from "./build-guide-balance";
import {
  fitsGuideStep,
  footprint,
  minimumGuideSteps,
  TARGET_MIN_PIECES,
  underfilled,
} from "./build-guide-workload";

import {
  guideRegion,
  plateNames,
  type GuideRegion,
  type GuideStep,
} from "./build-guide-region";
import type { GuideIndex } from "./build-guide-index";

export const MAX_GUIDE_STEP_TYPES = 6;
function guideStep(pieces: MosaicPlacement[], size: number): GuideStep {
  return {
    pieces,
    region: guideRegion(pieces),
    plates: [...new Set(pieces.flatMap((p) => plateNames(p, size)))],
  };
}

/** Every connected tray on a line is an interval. Taking the longest legal
 * prefix leaves the shortest suffix, so it minimizes the number of trays. */
function stripSteps(
  pieces: MosaicPlacement[],
  size: number,
): GuideStep[] | undefined {
  const bounds = guideRegion(pieces);
  if (bounds.width !== 1 && bounds.height !== 1) return;
  const horizontal = bounds.height === 1;
  const axis = horizontal ? "x" : "y";
  const span = horizontal ? "width" : "height";
  const sorted = [...pieces].sort((a, b) => a[axis] - b[axis]);
  let end = sorted[0][axis];
  const groups: MosaicPlacement[][] = [[]];
  const types = new Set<string>();
  let studs = 0;
  for (const piece of sorted) {
    if (piece[axis] !== end) return;
    end += piece[span];
    const type = `${piece.p}:${piece.c}`;
    const count = footprint(piece);
    if (
      !fitsGuideStep(groups.at(-1)!.length + 1, studs + count) ||
      (types.size === MAX_GUIDE_STEP_TYPES && !types.has(type))
    ) {
      studs = 0;
      groups.push([]);
      types.clear();
    }
    groups.at(-1)!.push(piece);
    studs += count;
    types.add(type);
  }

  // Start inside the seed's tray, then install the trays on each side from
  // the edge that already touches finished work.
  const seed = pieces[0];
  const center = groups.findIndex((group) => group.includes(seed));
  const group = groups[center];
  const pivot = group.indexOf(seed);
  const first = [
    ...group.slice(0, pivot + 1).reverse(),
    ...group.slice(pivot + 1),
  ];
  const steps = [guideStep(first, size)];
  for (let i = center - 1; i >= 0; i--)
    steps.push(guideStep(groups[i].reverse(), size));
  for (let i = center + 1; i < groups.length; i++)
    steps.push(guideStep(groups[i], size));
  return steps;
}

/** Every addition shares an edge with the current step. The next seed can use
 * any already installed edge, including edges from earlier windows. */
function* growSteps(
  index: GuideIndex,
  pieces: MosaicPlacement[],
  installed: Set<string>,
  order: "outward" | "sweep" | "frontier",
): Generator<void, GuideStep[]> {
  const sweep = order === "sweep";
  const available = new Set(pieces.map((p) => p.id));
  const seeds = new Set<MosaicPlacement>([pieces[0]]);
  let work = 0;
  for (const piece of pieces) {
    if (index.neighbors.get(piece.id)!.some((p) => installed.has(p.id)))
      seeds.add(piece);
    if (++work % 1024 === 0) yield;
  }
  const steps: GuideStep[] = [];
  for (const seed of seeds) {
    const types = new Set<string>();
    const batch: MosaicPlacement[] = [];
    let studs = 0;
    const queue = [seed];
    const enqueued = new Set([seed.id]);
    // Breadth-first growth gives a compact cluster around the seed. A second
    // pass follows alternating rows to leave fewer islands on busy grids.
    for (let head = 0; sweep ? queue.length : head < queue.length; ) {
      const piece = sweep ? queue.pop()! : queue[head++];
      const key = `${piece.p}:${piece.c}`;
      const count = footprint(piece);
      if (
        !fitsGuideStep(batch.length + 1, studs + count) ||
        (types.size === MAX_GUIDE_STEP_TYPES && !types.has(key))
      ) {
        seeds.add(piece);
        if (order === "frontier") {
          // End this breadth-first layer at the first missing tray type.
          // The remaining queue already touches the tray and can seed later pages.
          for (const next of queue.slice(head)) seeds.add(next);
          break;
        }
        continue;
      }
      types.add(key);
      available.delete(piece.id);
      seeds.delete(piece);
      batch.push(piece);
      studs += count;
      let neighbors = index.neighbors.get(piece.id)!;
      if (sweep) {
        // Stack order: pop the next piece on this row before changing rows.
        neighbors = [...neighbors].sort(
          (a, b) =>
            Math.abs(b.y - piece.y) - Math.abs(a.y - piece.y) ||
            (piece.y % 2 ? a.x - b.x : b.x - a.x) ||
            b.y - a.y,
        );
      }
      for (const neighbor of neighbors) {
        if (available.has(neighbor.id) && !enqueued.has(neighbor.id)) {
          enqueued.add(neighbor.id);
          queue.push(neighbor);
        }
      }
      if (++work % 1024 === 0) yield;
    }
    steps.push(guideStep(batch, index.size));
  }
  return steps;
}

/** The previous print layout sometimes found a shorter partition on small,
 * varied patches. Keep it as a candidate only after reconstructing an
 * installable edge-by-edge order within every proposed group. */
function* patchCandidate(
  index: GuideIndex,
  pieces: MosaicPlacement[],
  installed: Set<string>,
  best: GuideStep[],
): Generator<void, GuideStep[]> {
  const patches = new Map<string, MosaicPlacement[]>();
  for (const piece of pieces) {
    const key = `${Math.floor(piece.x / 8)}:${Math.floor(piece.y / 8)}`;
    const patch = patches.get(key);
    if (patch) patch.push(piece);
    else patches.set(key, [piece]);
  }
  const groups: MosaicPlacement[][] = [];
  let region: GuideRegion | undefined;
  const types = new Set<string>();
  for (const patch of patches.values()) {
    for (const piece of patch) {
      const key = `${piece.p}:${piece.c}`;
      const bounds = region ? guideRegion([region, piece]) : piece;
      // These dimensions reproduce the older partition as a fallback only.
      if (
        !region ||
        groups.at(-1)!.length === 64 ||
        bounds.width > 20 ||
        bounds.height > 20 ||
        (types.size === MAX_GUIDE_STEP_TYPES && !types.has(key))
      ) {
        groups.push([]);
        if (groups.length >= best.length) return best;
        types.clear();
        region = piece;
      } else region = bounds;
      groups.at(-1)!.push(piece);
      types.add(key);
    }
    yield;
  }
  const built = new Set(installed);
  const steps: GuideStep[] = [];
  for (const group of groups) {
    const first = built.size
      ? group.findIndex((p) =>
          index.neighbors.get(p.id)!.some((n) => built.has(n.id)),
        )
      : 0;
    if (first < 0) return best;
    [group[0], group[first]] = [group[first], group[0]];
    const connected = yield* growSteps(index, group, built, "outward");
    if (connected.length !== 1 || connected[0].pieces.length !== group.length)
      return best;
    steps.push(connected[0]);
    for (const piece of group) built.add(piece.id);
  }
  return steps;
}

export function smallSteps(steps: GuideStep[]) {
  return steps.filter(({ pieces }) =>
    underfilled(
      pieces.length,
      pieces.reduce((sum, piece) => sum + footprint(piece), 0),
    ),
  ).length;
}

export function compareShortSteps(a: GuideStep[], b: GuideStep[]) {
  const tiny = (steps: GuideStep[]) =>
    steps.filter(({ pieces }) => pieces.length < TARGET_MIN_PIECES).length;
  return tiny(a) - tiny(b) || smallSteps(a) - smallSteps(b);
}

export function* batchGuide(
  index: GuideIndex,
  pieces: MosaicPlacement[],
  installed: Set<string>,
) {
  const outward = yield* growSteps(index, pieces, installed, "outward");
  if (outward.length === 1) return outward;
  function* balance(steps: GuideStep[]) {
    if (!smallSteps(steps)) return steps;
    const groups = yield* balanceGuidePieces(
      steps.map((step) => step.pieces),
      index.neighbors,
      installed,
      MAX_GUIDE_STEP_TYPES,
    );
    return groups.map((group) => guideStep(group, index.size));
  }
  const prefer = (a: GuideStep[], b: GuideStep[]) =>
    a.length - b.length || compareShortSteps(a, b);
  const strip = stripSteps(pieces, index.size);
  let best = yield* balance(strip ?? outward);
  if (strip) return best;
  const covered = outward.flatMap((step) => step.pieces);
  const lowerBound = minimumGuideSteps(covered, MAX_GUIDE_STEP_TYPES);
  for (const mode of ["sweep", "frontier"] as const) {
    if (best.length === lowerBound && !smallSteps(best)) break;
    const candidate = yield* balance(
      yield* growSteps(index, pieces, installed, mode),
    );
    if (prefer(candidate, best) < 0) best = candidate;
  }
  if (best.length > lowerBound) {
    const patch = yield* patchCandidate(index, pieces, installed, best);
    if (patch !== best) {
      const candidate = yield* balance(patch);
      if (prefer(candidate, best) < 0) best = candidate;
    }
  }
  return best;
}
