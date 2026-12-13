import type { Anchor } from "./board";
import type { Candidate } from "./palette";
import { type Template, readPatch, squaredError, template } from "./patch";
import { type Preference, adjustment } from "./scoring";
import type { Raster } from "./images";

export interface SearchOptions extends Preference {
  cap: number | null;
  mask: string | null;
  target: Raster;
  scale: number;
}
export function allowed({ mask, width }: SearchOptions, origin: Anchor, piece: Candidate) {
  if (mask === null) {
    return true;
  }
  for (let { row } = origin; row < origin.row + piece.height; row += 1) {
    for (let { column } = origin; column < origin.column + piece.width; column += 1) {
      const kind = Number(mask[row * width + column]);
      if (kind !== 0 && kind !== piece.family) {
        return false;
      }
    }
  }
  return true;
}
interface Ranked {
  piece: Candidate;
  score: number;
  index: number;
}
interface Group {
  width: number;
  height: number;
  faces: Template[];
}
function groups(pool: Candidate[], scale: number) {
  const options = new Map<number, Group>();
  for (const [index, piece] of pool.entries()) {
    const key = piece.width * 16 + piece.height;
    const group = options.get(key) ?? { width: piece.width, height: piece.height, faces: [] };
    group.faces.push(template(piece, index, scale));
    options.set(key, group);
  }
  return [...options.values()];
}
function patchFor(group: Group, options: SearchOptions, origin: Anchor) {
  const { scale } = options;
  return readPatch(
    options.target,
    { column: origin.column * scale, row: origin.row * scale },
    { width: group.width * scale, height: group.height * scale },
  );
}
function closest(
  faces: Template[],
  patch: ReturnType<typeof readPatch>,
  eligible: (piece: Candidate) => boolean,
) {
  let best: Ranked | null = null;
  for (const face of faces) {
    if (eligible(face.piece)) {
      const error = squaredError(patch, face, best?.score ?? Infinity);
      if (error < (best?.score ?? Infinity)) {
        best = { piece: face.piece, score: error, index: face.index };
      }
    }
  }
  return best === null ? [] : [best];
}
function rankGroup(group: Group, options: SearchOptions, origin: Anchor) {
  const patch = patchFor(group, options, origin);
  const eligible = (piece: Candidate) => options.mask === null || allowed(options, origin, piece);
  const ranks =
    options.cap === null
      ? closest(group.faces, patch, eligible)
      : group.faces
          .filter((face) => eligible(face.piece))
          .map((face) => ({
            piece: face.piece,
            index: face.index,
            score: squaredError(patch, face, Infinity),
          }));
  for (const choice of ranks) {
    choice.score =
      choice.score / (patch.pixels.length / 3) + adjustment(choice.piece, origin, options);
  }
  return ranks;
}
function rank(palette: Group[], options: SearchOptions, origin: Anchor) {
  const candidates: Ranked[] = [];
  for (const group of palette) {
    if (
      origin.column + group.width <= options.width &&
      origin.row + group.height <= options.height
    ) {
      for (const choice of rankGroup(group, options, origin)) {
        candidates.push(choice);
      }
    }
  }
  return candidates
    .toSorted((left, right) => left.score - right.score || left.index - right.index)
    .map(({ piece }) => piece);
}
function evict(cache: Map<number, Candidate[]>) {
  if (cache.size >= 32) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) {
      cache.delete(oldest);
    }
  }
}
export function createRanker(pool: Candidate[], options: SearchOptions, geometryOnly = false) {
  if (geometryOnly) {
    return (origin: Anchor) =>
      pool
        .filter(
          (piece) =>
            origin.column + piece.width <= options.width &&
            origin.row + piece.height <= options.height &&
            allowed(options, origin, piece),
        )
        .toSorted(
          (left, right) => adjustment(left, origin, options) - adjustment(right, origin, options),
        );
  }
  const palette = groups(pool, options.scale);
  const cache = new Map<number, Candidate[]>();
  return (origin: Anchor) => {
    const key = origin.row * options.width + origin.column;
    const cached = cache.get(key);
    if (cached) {
      return cached;
    }
    evict(cache);
    const pieces = rank(palette, options, origin);
    cache.set(key, pieces);
    return pieces;
  };
}
