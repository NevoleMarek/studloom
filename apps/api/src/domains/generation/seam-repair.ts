import type { Anchor, Placed } from "./board";
import type { Candidate } from "./palette";
import { type SearchOptions, allowed } from "./ranking";
import { counted, meanError, preferenceCost } from "./scoring";

function* cells({ column, row, piece }: Placed, width: number) {
  for (let line = row; line < row + piece.height; line += 1) {
    const start = line * width + column;
    for (let index = start; index < start + piece.width; index += 1) {
      yield index;
    }
  }
}
export class SeamRepair {
  readonly #options: SearchOptions;
  readonly #rank: (origin: Anchor) => Candidate[];
  readonly #owners: (Placed | undefined)[];
  readonly #counts = new Map<number, number>();

  public constructor(
    layout: Placed[],
    rank: (origin: Anchor) => Candidate[],
    options: SearchOptions,
  ) {
    this.#options = options;
    this.#rank = rank;
    this.#owners = Array.from({ length: options.width * options.height });
    this.#replace(layout, true);
  }

  public owner(index: number) {
    return this.#owners[index];
  }
  #replace(placements: Placed[], install: boolean) {
    for (const placed of placements) {
      const id = placed.piece.identity;
      this.#counts.set(id, (this.#counts.get(id) ?? 0) + (install ? 1 : -1));
      for (const index of cells(placed, this.#options.width)) {
        this.#owners[index] = install ? placed : undefined;
      }
    }
  }
  #inStock(piece: Candidate) {
    return (
      this.#options.cap === null || (this.#counts.get(piece.identity) ?? 0) < this.#options.cap
    );
  }
  #fit(origin: Anchor, piece: Candidate) {
    const placed = { ...origin, piece };
    return (
      this.#inStock(piece) &&
      [...cells(placed, this.#options.width)].every((index) => !this.#owners[index])
    );
  }
  #fill(removed: Placed[], added: Placed[]) {
    const { width } = this.#options;
    const gaps = removed
      .flatMap((placed) => [...cells(placed, width)])
      .toSorted((left, right) => left - right);
    for (const index of gaps) {
      if (!this.#owners[index] && !this.#fillCell(index, added)) {
        return false;
      }
    }
    return true;
  }
  #fillCell(index: number, added: Placed[]) {
    const { width } = this.#options;
    const origin = { column: index % width, row: Math.floor(index / width) };
    const piece = this.#rank(origin).find((candidate) => this.#fit(origin, candidate));
    if (!piece) {
      return false;
    }
    const placed = { ...origin, piece };
    added.push(placed);
    this.#replace([placed], true);
    return true;
  }
  #acceptable(removed: Placed[], added: Placed[]) {
    if (
      this.#options.strategy !== "balanced" &&
      counted(added, this.#options.strategy) > counted(removed, this.#options.strategy)
    ) {
      return false;
    }
    return meanError(added, this.#options) <= meanError(removed, this.#options) + preferenceCost;
  }
  #overlaps(bridge: Placed, protect: (piece: Placed) => boolean) {
    const overlapped = new Set<Placed>();
    for (const index of cells(bridge, this.#options.width)) {
      const placed = this.#owners[index];
      if (!placed || protect(placed)) {
        return null;
      }
      overlapped.add(placed);
    }
    return overlapped;
  }
  #install(bridges: Placed[]) {
    const added: Placed[] = [];
    for (const bridge of bridges) {
      if (!this.#inStock(bridge.piece)) {
        break;
      }
      added.push(bridge);
      this.#replace([bridge], true);
    }
    return added;
  }
  #repack(bridges: Placed[], removed: Placed[]) {
    this.#replace(removed, false);
    const added = this.#install(bridges);
    const filled = added.length === bridges.length && this.#fill(removed, added);
    if (filled && this.#acceptable(removed, added)) {
      return "installed";
    }
    this.#replace(added, false);
    this.#replace(removed, true);
    return filled ? "rejected" : "gaps";
  }
  #attempt(bridge: Placed, vertical: boolean, protect: (piece: Placed) => boolean) {
    const overlapped = this.#overlaps(bridge, protect);
    if (
      !overlapped ||
      (!this.#inStock(bridge.piece) &&
        ![...overlapped].some(({ piece }) => piece.identity === bridge.piece.identity))
    ) {
      return false;
    }
    const result = this.#repack([bridge], [...overlapped]);
    if (result !== "gaps") {
      return result === "installed";
    }
    // When one strip leaves untileable gaps, try its neighbor with a parallel bridge.
    return [1, -1].some((direction) => {
      const neighbor = this.#neighbor(bridge, vertical, direction);
      const others = neighbor && this.#overlaps(neighbor, protect);
      return Boolean(
        neighbor &&
        others &&
        this.#repack([bridge, neighbor], [...new Set([...overlapped, ...others])]) === "installed",
      );
    });
  }
  #neighbor(bridge: Placed, vertical: boolean, direction: number) {
    const { piece } = bridge;
    const column = bridge.column + (vertical ? 0 : direction * piece.width);
    const row = bridge.row + (vertical ? direction * piece.height : 0);
    if (
      column < 0 ||
      row < 0 ||
      column + piece.width > this.#options.width ||
      row + piece.height > this.#options.height
    ) {
      return null;
    }
    return allowed(this.#options, { column, row }, piece) ? { column, row, piece } : null;
  }
  public bridge(
    origin: Anchor,
    candidates: Candidate[],
    { vertical, protect }: { vertical: boolean; protect: (piece: Placed) => boolean },
  ) {
    return candidates.some(
      (piece) =>
        (vertical ? piece.width : piece.height) > 1 &&
        this.#attempt({ ...origin, piece }, vertical, protect),
    );
  }
  public layout() {
    return [...new Set(this.#owners)].filter((placed) => placed !== undefined);
  }
}
