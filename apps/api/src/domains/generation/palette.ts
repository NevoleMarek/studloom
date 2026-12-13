import {
  type MosaicPlacement,
  REGULAR_PARTS,
  type ShapeProfile,
  type TileCatalogEntry,
  baseplateSwatches,
  hasFullSeamFootprint,
  supportedFootprint,
} from "@lego-art/shared";
import { GenerationError } from "./errors";

export type SupportedEntry = TileCatalogEntry & {
  dimensions_studs: [number, number];
  rgb: string;
  height_ldu: number;
  top_connection: "flat" | "stud";
};

export function validatePalette(entries: TileCatalogEntry[]): asserts entries is SupportedEntry[] {
  if (entries.length === 0) {
    throw new GenerationError("Select at least one supported part/color entry.");
  }
  for (const entry of entries) {
    const dimensions = entry.dimensions_studs ?? [0, 0];
    if (
      entry.placement_compatibility !== "supported" ||
      !supportedFootprint(dimensions[0] ?? 0, dimensions[1] ?? 0) ||
      (Math.max(...dimensions) > 4 &&
        (entry.decorated || !Object.hasOwn(REGULAR_PARTS, entry.part_id))) ||
      !Number.isFinite(entry.height_ldu) ||
      (entry.height_ldu ?? 0) <= 0 ||
      entry.bottom_connection !== "stud" ||
      (entry.top_connection !== "flat" && entry.top_connection !== "stud") ||
      !/^[\da-f]{6}$/iu.test(entry.rgb ?? "")
    ) {
      throw new GenerationError(
        `${entry.part_id}:${entry.color_id} is not a supported stud-attached part/color.`,
      );
    }
  }
}

export function compareEntries(left: TileCatalogEntry, right: TileCatalogEntry) {
  if (left.part_id < right.part_id) {
    return -1;
  }
  if (left.part_id > right.part_id) {
    return 1;
  }
  return left.color_id - right.color_id;
}

export function baseplateColor(id: number | null, swatches = baseplateSwatches()) {
  switch (id) {
    case 15:
    case 2:
    case 71: {
      return swatches[id];
    }
    case null: {
      return "F4F4F5";
    }
    default: {
      throw new GenerationError("Unsupported baseplate color.");
    }
  }
}

type Point = readonly [number, number];
function inside(polygon: readonly Point[], horizontal: number, vertical: number) {
  let active = false;
  let previous = polygon.at(-1);
  for (const point of polygon) {
    if (
      previous &&
      point[1] > vertical !== previous[1] > vertical &&
      horizontal <
        ((previous[0] - point[0]) * (vertical - point[1])) / (previous[1] - point[1]) + point[0]
    ) {
      active = !active;
    }
    previous = point;
  }
  return active;
}

function exposeBase(
  samples: Buffer,
  shape: ShapeProfile,
  { width, scale, base }: { width: number; scale: number; base: Buffer },
) {
  for (let pixel = 0; pixel < samples.length / 3; pixel += 1) {
    const horizontal = ((pixel % width) + 0.5) / scale;
    const vertical = (Math.floor(pixel / width) + 0.5) / scale;
    if (
      !inside(shape.outline, horizontal, vertical) ||
      shape.holes.some((hole) => inside(hole, horizontal, vertical))
    ) {
      base.copy(samples, pixel * 3);
    }
  }
}
function face(entry: SupportedEntry, scale: number, base: string) {
  const [width, height] = entry.dimensions_studs;
  if (entry.artwork) {
    return Buffer.from(entry.artwork.samples.join(""), "hex");
  }
  const material = Buffer.from(entry.rgb, "hex");
  const samples = Buffer.alloc(width * height * scale * scale * 3, material);
  if (entry.shape_profile) {
    exposeBase(samples, entry.shape_profile, {
      width: width * scale,
      scale,
      base: Buffer.from(base, "hex"),
    });
  }
  return samples;
}

function clockwise(pixels: Buffer, width: number, height: number) {
  const rotated = Buffer.alloc(pixels.length);
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      const start = (row * width + col) * 3;
      pixels.copy(rotated, (col * height + height - 1 - row) * 3, start, start + 3);
    }
  }
  return rotated;
}

const families = new Map([
  ["tiles", 1],
  ["round-tiles", 1],
  ["modified-tiles", 1],
  ["plates", 2],
  ["round-plates", 2],
  ["modified-plates", 2],
  ["bricks", 3],
  ["round-bricks", 3],
  ["modified-bricks", 3],
]);
export interface Candidate {
  entry: SupportedEntry;
  width: number;
  height: number;
  rotation: MosaicPlacement["rotation"];
  identity: number;
  family: number;
  samples: Buffer;
  uniform: boolean;
}

interface FaceOptions {
  scale: number;
  base: string;
  capped: boolean;
  painted: boolean;
  seams: boolean;
}
function rotations(piece: Candidate, scale: number) {
  const variants: Candidate[] = [];
  let current = piece;
  for (const rotation of [0, 90, 180, 270] as const) {
    variants.push({ ...current, rotation });
    if (current.uniform && (current.width === current.height || rotation === 90)) {
      break;
    }
    current = {
      ...piece,
      width: current.height,
      height: current.width,
      samples: current.uniform
        ? current.samples
        : clockwise(current.samples, current.width * scale, current.height * scale),
    };
  }
  return variants;
}

function templates(entry: SupportedEntry, identity: number, options: FaceOptions) {
  const [width, height] = entry.dimensions_studs;
  const samples = face(entry, options.scale, options.base);
  const uniform = samples.every((value, index) => value === samples[index % 3]);
  return rotations(
    {
      entry,
      width,
      height,
      samples,
      uniform,
      rotation: 0,
      identity,
      family: families.get(entry.brick_family ?? "") ?? 0,
    },
    options.scale,
  );
}

export function candidates(entries: SupportedEntry[], options: FaceOptions) {
  const pool: Candidate[] = [];
  const shared = new Set<string>();
  for (const [identity, entry] of entries.toSorted(compareEntries).entries()) {
    const seen = options.capped ? new Set<string>() : shared;
    for (const piece of templates(entry, identity, options)) {
      const key = `${options.seams && hasFullSeamFootprint(entry) ? 1 : 0},${piece.width},${piece.height},${options.painted ? piece.family : 0},${piece.samples.toString("base64")}`;
      if (!seen.has(key)) {
        pool.push(piece);
        seen.add(key);
      }
    }
  }
  return pool.toSorted(
    (left, right) =>
      right.width * right.height - left.width * left.height ||
      compareEntries(left.entry, right.entry) ||
      left.rotation - right.rotation,
  );
}
