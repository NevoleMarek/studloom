import { type Anchor, Board } from "./board";
import { GenerationError } from "./errors";
import { reinforceSeams } from "./seams";
import type { Candidate } from "./palette";
import { PlacementSearchLimitError } from "./placement-search-limit";
import { type SearchOptions, createRanker } from "./ranking";

const maskFailure =
  "Selected parts cannot cover the painted piece types with this layout and repetition cap. Select the needed Tile, Plate, or Brick parts, erase painted regions, add smaller parts, or increase the repetition cap.";
const gapFailure = "Selected parts cannot cover this baseplate without gaps or overlaps.";
const capFailure =
  "Selected parts cannot cover this baseplate under this repetition cap. Increase the cap or select more part/color combinations.";

function greatestDivisor(left: number, right: number): number {
  return right ? greatestDivisor(right, left % right) : left;
}
function reachable(size: number, spans: Set<number>) {
  const lengths = new Set([0]);
  for (let length = 1; length <= size; length += 1) {
    for (const span of spans) {
      if (lengths.has(length - span)) {
        lengths.add(length);
        break;
      }
    }
  }
  return lengths.has(size);
}
function coverage(pool: Candidate[]) {
  const areas = new Map(pool.map((piece) => [piece.identity, piece.width * piece.height]));
  let capacity = 0;
  let divisor = 0;
  for (const area of areas.values()) {
    capacity += area;
    divisor = greatestDivisor(divisor, area);
  }
  return { capacity, divisor };
}
function validateCoverage(pool: Candidate[], { width, height, cap, mask }: SearchOptions) {
  const families = new Set(pool.map((piece) => piece.family));
  if (mask !== null && mask.split("").some((cell) => cell !== "0" && !families.has(Number(cell)))) {
    throw new GenerationError(maskFailure);
  }
  const { divisor, capacity } = coverage(pool);
  if (
    !reachable(width, new Set(pool.map((piece) => piece.width))) ||
    !reachable(height, new Set(pool.map((piece) => piece.height))) ||
    (width * height) % divisor !== 0
  ) {
    throw new GenerationError(mask === null ? gapFailure : maskFailure);
  }
  if (cap !== null && capacity * cap < width * height) {
    throw new GenerationError(
      mask === null
        ? "Selected parts have insufficient coverage capacity under this repetition cap. Increase the cap or select more part/color combinations."
        : maskFailure,
    );
  }
}
interface Frame extends Anchor {
  position: number;
}
class Search {
  readonly #board: Board;
  readonly #options: SearchOptions;
  readonly #rank: ReturnType<typeof createRanker>;
  readonly #failed = new Set<string>();
  readonly #stack: Frame[] = [{ column: 0, row: 0, position: 0 }];

  public constructor(rank: ReturnType<typeof createRanker>, options: SearchOptions) {
    this.#options = options;
    this.#board = new Board(options, options.cap);
    this.#rank = rank;
  }
  #choice(frame: Frame) {
    const options = this.#rank(frame);
    if (this.#options.cap === null) {
      return options[frame.position];
    }
    let eligible = 0;
    for (const piece of options) {
      if (this.#board.available(frame, piece)) {
        if (eligible === frame.position) {
          return piece;
        }
        eligible += 1;
      }
    }
    return null;
  }
  #advance(frame: Frame, piece: Candidate) {
    frame.position += 1;
    if (!this.#board.free(frame, piece)) {
      return false;
    }
    this.#board.append(frame, piece);
    const next = this.#board.next(frame);
    if (next === null) {
      return true;
    }
    this.#visit(next);
    return false;
  }
  #visit(next: Anchor) {
    if (this.#failed.size > 0 && this.#failed.has(this.#board.key())) {
      this.#board.undo();
    } else {
      this.#stack.push({ ...next, position: 0 });
    }
  }
  #checkBudget(attempt: number) {
    if (attempt > 100_000) {
      const guidance =
        this.#options.cap === null
          ? "Add smaller parts or change dimensions."
          : "Increase the repetition cap or add smaller parts and more part/color combinations.";
      throw new PlacementSearchLimitError(
        this.#options.mask === null
          ? `No complete layout found within the placement search limit. ${guidance}`
          : maskFailure,
      );
    }
  }
  #backtrack() {
    this.#failed.add(this.#board.key());
    this.#stack.pop();
    this.#board.undo();
  }
  #step(frame: Frame) {
    const piece = this.#choice(frame);
    if (piece) {
      return this.#advance(frame, piece);
    }
    this.#backtrack();
    return false;
  }
  public layout() {
    for (let attempt = 1; this.#stack.length > 0; attempt += 1) {
      this.#checkBudget(attempt);
      const frame = this.#stack.at(-1);
      if (!frame) {
        break;
      }
      if (this.#step(frame)) {
        return this.#board.pieces;
      }
    }
    const detail = this.#options.cap === null ? gapFailure : capFailure;
    throw new GenerationError(this.#options.mask === null ? detail : maskFailure);
  }
}
export function place(pool: Candidate[], options: SearchOptions, rankingSeam = options.seam) {
  validateCoverage(pool, options);
  // Rotating a single plain color cannot change the completed picture's error.
  const [first] = pool;
  const geometryOnly =
    options.seam !== null &&
    first !== undefined &&
    !first.entry.artwork &&
    !first.entry.shape_profile &&
    !first.entry.decorated &&
    pool.every((piece) => piece.identity === first.identity && piece.uniform);
  const rank = createRanker(pool, { ...options, seam: rankingSeam }, geometryOnly);
  const layout = new Search(rank, options).layout();
  return reinforceSeams(layout, pool, { ...options, rank });
}
