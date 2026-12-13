import { SEAM_COVERAGE_TARGET, hasFullSeamFootprint } from "@lego-art/shared";
import type { Anchor, Dimensions, Placed } from "./board";
import type { Candidate } from "./palette";
import { type SearchOptions, createRanker } from "./ranking";
import { SeamRepair } from "./seam-repair";

interface Joint {
  vertical: boolean;
  line: number;
  start: number;
  covered: number;
}
function joints({ width, height }: Dimensions, size: number) {
  const result: Joint[] = [];
  for (let row = 0; row < height; row += size) {
    for (let column = 0; column < width; column += size) {
      if (column > 0) {
        result.push({ vertical: true, line: column, start: row, covered: 0 });
      }
      if (row > 0) {
        result.push({ vertical: false, line: row, start: column, covered: 0 });
      }
    }
  }
  return result;
}
function originAt(joint: Joint, offset: number): Anchor {
  const along = joint.start + offset;
  return joint.vertical
    ? { column: joint.line - 1, row: along }
    : { column: along, row: joint.line - 1 };
}
function crosses({ column, row, piece }: Placed, size: number) {
  return (
    Math.floor(column / size) !== Math.floor((column + piece.width - 1) / size) ||
    Math.floor(row / size) !== Math.floor((row + piece.height - 1) / size)
  );
}
class Reinforcement {
  readonly #size: number;
  readonly #options: SearchOptions;
  readonly #board: SeamRepair;
  readonly #joints: Joint[];
  readonly #solid: Set<Candidate>;
  readonly #bridges: (origin: Anchor) => Candidate[];

  public constructor(
    layout: Placed[],
    pool: Candidate[],
    options: SearchOptions & { seam: number; rank: (origin: Anchor) => Candidate[] },
  ) {
    this.#size = options.seam;
    this.#options = options;
    this.#joints = joints(options, options.seam);
    this.#solid = new Set(pool.filter((piece) => hasFullSeamFootprint(piece.entry)));
    this.#bridges =
      this.#solid.size === pool.length ? options.rank : createRanker([...this.#solid], options);
    this.#board = new SeamRepair(layout, options.rank, options);
  }
  #crossed(joint: Joint, origin: Anchor) {
    const index = origin.row * this.#options.width + origin.column;
    const owner = this.#board.owner(index);
    const next = this.#board.owner(index + (joint.vertical ? 1 : this.#options.width));
    return owner !== undefined && owner === next && this.#solid.has(owner.piece);
  }
  #measure() {
    for (const joint of this.#joints) {
      joint.covered = 0;
      for (let offset = 0; offset < this.#size; offset += 1) {
        if (this.#crossed(joint, originAt(joint, offset))) {
          joint.covered += 1;
        }
      }
    }
  }
  #improve(joint: Joint, offset: number) {
    const origin = originAt(joint, offset);
    if (joint.covered >= this.#size * SEAM_COVERAGE_TARGET || this.#crossed(joint, origin)) {
      return;
    }
    const improved = this.#board.bridge(origin, this.#bridges(origin), {
      vertical: joint.vertical,
      protect: (placed) => crosses(placed, this.#size) && this.#solid.has(placed.piece),
    });
    if (improved) {
      this.#measure();
    }
  }
  public layout() {
    this.#measure();
    // Give every neighboring plate pair a turn. Visit evenly spaced positions before filling gaps.
    for (const phase of [1, 3, 0, 2]) {
      for (let offset = phase; offset < this.#size; offset += 4) {
        for (const joint of this.#joints) {
          this.#improve(joint, offset);
        }
      }
    }
    return {
      placements: this.#board.layout(),
      covered: this.#joints.map((joint) => joint.covered),
    };
  }
}

export function reinforceSeams(
  layout: Placed[],
  pool: Candidate[],
  options: SearchOptions & { rank: (origin: Anchor) => Candidate[] },
) {
  if (options.seam === null || !pool.some((piece) => piece.width * piece.height > 1)) {
    return { placements: layout, covered: [] };
  }
  return new Reinforcement(layout, pool, { ...options, seam: options.seam }).layout();
}
