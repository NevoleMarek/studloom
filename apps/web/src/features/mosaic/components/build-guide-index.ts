import { physicalBaseplateSize } from "../lib/baseplate-size";
import type { MosaicPlacement, MosaicResponse } from "../lib/mosaic-types";
import { footprint } from "./build-guide-workload";

export type Plate = { key: string; column: number; row: number };
export type GuideIndex = {
  size: number;
  order: MosaicPlacement[];
  neighbors: Map<string, MosaicPlacement[]>;
  memberships: Map<string, Plate[]>;
  platePieces: Map<string, MosaicPlacement[]>;
  plates: Plate[];
  rank: Map<string, number>;
};

/** One indexed traversal serves both synchronous callers and cooperative book planning. */
export function* indexGuide(
  mosaic: MosaicResponse,
  start: { x: number; y: number },
): Generator<void, GuideIndex> {
  if (
    !Number.isInteger(start.x) ||
    !Number.isInteger(start.y) ||
    start.x < 0 ||
    start.y < 0 ||
    start.x >= mosaic.width ||
    start.y >= mosaic.height
  )
    throw new Error("Choose a starting stud inside the mosaic.");
  if (
    !Number.isInteger(mosaic.width) ||
    !Number.isInteger(mosaic.height) ||
    mosaic.width <= 0 ||
    mosaic.height <= 0 ||
    mosaic.cells.length !== mosaic.width * mosaic.height ||
    mosaic.piece_count !== mosaic.placements.length
  )
    throw new Error("The mosaic has disconnected or missing placements.");
  const size = physicalBaseplateSize(mosaic) ?? 32;
  if (size !== 32 && size !== 48)
    throw new Error("Unsupported guide layout: use 32- or 48-stud baseplates.");
  const byId = new Map<string, MosaicPlacement>();
  let work = 0;
  for (const piece of mosaic.placements) {
    if (
      !piece.id ||
      byId.has(piece.id) ||
      ![piece.x, piece.y, piece.width, piece.height].every(Number.isInteger) ||
      piece.x < 0 ||
      piece.y < 0 ||
      piece.width <= 0 ||
      piece.height <= 0 ||
      piece.x + piece.width > mosaic.width ||
      piece.y + piece.height > mosaic.height
    )
      throw new Error("The mosaic has invalid or duplicate placements.");
    byId.set(piece.id, piece);
    if (++work % 512 === 0) yield;
  }
  const first = mosaic.cells[start.y * mosaic.width + start.x]?.placement_id;
  if (!first || !byId.has(first))
    throw new Error("The starting stud has no piece.");
  const cellCounts = new Map<string, number>();
  for (let cell = 0; cell < mosaic.cells.length; cell++) {
    const piece = byId.get(mosaic.cells[cell]?.placement_id);
    const x = cell % mosaic.width,
      y = Math.floor(cell / mosaic.width);
    if (
      !piece ||
      x < piece.x ||
      x >= piece.x + piece.width ||
      y < piece.y ||
      y >= piece.y + piece.height
    )
      throw new Error("The mosaic has disconnected or missing placements.");
    cellCounts.set(piece.id, (cellCounts.get(piece.id) ?? 0) + 1);
    if (++work % 512 === 0) yield;
  }
  const neighbors = new Map<string, MosaicPlacement[]>();
  const memberships = new Map<string, Plate[]>();
  const platePieces = new Map<string, MosaicPlacement[]>();
  const plateMap = new Map<string, Plate>();
  for (const piece of byId.values()) {
    if (cellCounts.get(piece.id) !== footprint(piece))
      throw new Error("The mosaic has disconnected or missing placements.");
    const adjacent = new Set<string>();
    const add = (x: number, y: number) => {
      if (x >= 0 && y >= 0 && x < mosaic.width && y < mosaic.height) {
        const id = mosaic.cells[y * mosaic.width + x].placement_id;
        if (id !== piece.id) adjacent.add(id);
      }
    };
    for (let x = piece.x; x < piece.x + piece.width; x++) {
      add(x, piece.y - 1);
      add(x, piece.y + piece.height);
      if (++work % 512 === 0) yield;
    }
    for (let y = piece.y; y < piece.y + piece.height; y++) {
      add(piece.x - 1, y);
      add(piece.x + piece.width, y);
      if (++work % 512 === 0) yield;
    }
    neighbors.set(
      piece.id,
      [...adjacent]
        .map((id) => byId.get(id)!)
        .sort((pa, pb) => {
          return (
            Math.hypot(
              pa.x + pa.width / 2 - start.x,
              pa.y + pa.height / 2 - start.y,
            ) -
              Math.hypot(
                pb.x + pb.width / 2 - start.x,
                pb.y + pb.height / 2 - start.y,
              ) || pa.id.localeCompare(pb.id)
          );
        }),
    );
    const plates: Plate[] = [];
    for (
      let row = Math.floor(piece.y / size);
      row <= Math.floor((piece.y + piece.height - 1) / size);
      row++
    )
      for (
        let column = Math.floor(piece.x / size);
        column <= Math.floor((piece.x + piece.width - 1) / size);
        column++
      ) {
        const key = `${row}:${column}`,
          plate = plateMap.get(key) ?? { key, row, column };
        plateMap.set(key, plate);
        plates.push(plate);
        const contents = platePieces.get(key);
        if (contents) contents.push(piece);
        else platePieces.set(key, [piece]);
      }
    if (
      plates.at(-1)!.column - plates[0].column > 1 ||
      plates.at(-1)!.row - plates[0].row > 1
    )
      throw new Error(
        "Unsupported guide layout: a whole piece spans three or more baseplates along one axis.",
      );
    memberships.set(piece.id, plates);
    if (++work % 512 === 0) yield;
  }
  const seen = new Set([first]),
    queue = [first],
    order: MosaicPlacement[] = [];
  for (let head = 0; head < queue.length; head++) {
    const id = queue[head];
    order.push(byId.get(id)!);
    for (const adjacent of neighbors.get(id)!)
      if (!seen.has(adjacent.id)) {
        seen.add(adjacent.id);
        queue.push(adjacent.id);
      }
    if (++work % 512 === 0) yield;
  }
  if (seen.size !== byId.size)
    throw new Error("The mosaic has disconnected or missing placements.");
  return {
    size,
    order,
    neighbors,
    memberships,
    platePieces,
    plates: [...plateMap.values()],
    rank: new Map(order.map((piece, rank) => [piece.id, rank])),
  };
}
