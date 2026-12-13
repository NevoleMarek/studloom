import type { Candidate } from "./palette";

export interface Dimensions {
  width: number;
  height: number;
}
export interface Anchor {
  column: number;
  row: number;
}
export interface Placed extends Anchor {
  piece: Candidate;
}

export class Board {
  readonly #width: number;
  readonly #occupied: Buffer;
  readonly #counts = new Map<number, number>();
  readonly #cap: number | null;
  public readonly pieces: Placed[] = [];

  public constructor(dimensions: Dimensions, cap: number | null) {
    this.#width = dimensions.width;
    this.#occupied = Buffer.alloc(dimensions.width * dimensions.height);
    this.#cap = cap;
  }

  public free({ column, row }: Anchor, piece: Candidate) {
    for (let line = row; line < row + piece.height; line += 1) {
      const start = line * this.#width + column;
      for (let index = start; index < start + piece.width; index += 1) {
        if (this.#occupied[index] !== 0) {
          return false;
        }
      }
    }
    return true;
  }

  public available(origin: Anchor, piece: Candidate) {
    return (
      (this.#cap === null || (this.#counts.get(piece.identity) ?? 0) < this.#cap) &&
      this.free(origin, piece)
    );
  }

  public next({ column, row }: Anchor): Anchor | null {
    const index = this.#occupied.indexOf(0, row * this.#width + column);
    return index === -1
      ? null
      : { column: index % this.#width, row: Math.floor(index / this.#width) };
  }

  #update({ column, row, piece }: Placed, occupied: boolean) {
    for (let line = row; line < row + piece.height; line += 1) {
      const start = line * this.#width + column;
      this.#occupied.fill(Number(occupied), start, start + piece.width);
    }
    if (this.#cap !== null) {
      this.#counts.set(
        piece.identity,
        (this.#counts.get(piece.identity) ?? 0) + (occupied ? 1 : -1),
      );
    }
  }
  public append(origin: Anchor, piece: Candidate) {
    const placed = { column: origin.column, row: origin.row, piece };
    this.pieces.push(placed);
    this.#update(placed, true);
  }
  public undo() {
    const previous = this.pieces.pop();
    if (previous) {
      this.#update(previous, false);
    }
  }
  public key() {
    const usage = [...this.#counts]
      .filter(([, count]) => count > 0)
      .toSorted(([left], [right]) => left - right);
    return `${this.#occupied.toString("base64")};${usage.join("/")}`;
  }
}
