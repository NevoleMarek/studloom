import { realpath } from "node:fs/promises";
import path from "node:path";
import { GeometryError } from "./errors";
import { type Source, readModel, resolveModel, sourceMetadata } from "./ldraw-source";
import {
  type Bounds,
  type Point,
  type Pose,
  childPose,
  identity,
  transform,
} from "./ldraw-transform";

export type { Bounds, Point } from "./ldraw-transform";
export { GeometryError } from "./errors";
export { sha256 } from "./ldraw-source";
export interface Face {
  color: string;
  points: Point[];
}
interface Walk {
  root: string;
  artwork: boolean;
  seen: Set<string>;
  stack: Set<string>;
  count: number;
}
const lineSizes = new Map([
  ["2", 2],
  ["3", 3],
  ["4", 4],
  ["5", 2],
]);
function recordVisit(key: string, walk: Walk) {
  if (walk.stack.has(key) || walk.stack.size >= 64) {
    throw new GeometryError(`Cyclic or too-deep LDraw reference: ${key}`);
  }
  walk.stack.add(key);
  walk.seen.add(key);
  if (walk.seen.size > 10_000) {
    throw new GeometryError("LDraw source-file limit exceeded");
  }
}
function addCount(vertices: number, walk: Walk) {
  walk.count += walk.artwork ? 1 : vertices;
  if (walk.count > (walk.artwork ? 200_000 : 2_000_000)) {
    throw new GeometryError(
      walk.artwork ? "Artwork polygon limit exceeded" : "LDraw vertex limit exceeded",
    );
  }
}
function vertexCount(kind: string, artwork: boolean) {
  return artwork && kind !== "3" && kind !== "4" ? 0 : (lineSizes.get(kind) ?? 0);
}
function parseLine(line: string, artwork: boolean) {
  if (artwork && (line.includes("!TEXMAP") || line.startsWith("0 !DATA"))) {
    throw new GeometryError("Texture-mapped artwork is not supported");
  }
  return line.trim().split(/\s+/u);
}
function polygon(tokens: string[], pose: Pose, walk: Walk): Face | null {
  const count = vertexCount(tokens[0] ?? "", walk.artwork);
  if (count === 0) {
    return null;
  }
  if (tokens.length < 2 + 3 * count || (walk.artwork && tokens.length !== 2 + 3 * count)) {
    throw new GeometryError("Invalid geometry line");
  }
  addCount(count, walk);
  const points = Array.from({ length: count }, (_unused, index) =>
    transform(tokens.slice(2 + index * 3, 5 + index * 3).map(Number), pose),
  );
  if (points.some((point) => !point.every((value) => Number.isFinite(value)))) {
    throw new GeometryError("Non-finite LDraw geometry");
  }
  return { points, color: tokens[1] === "16" ? pose.color : (tokens[1] ?? "") };
}
function expandBounds(bounds: Bounds, point: Point) {
  for (const axis of [0, 1, 2] as const) {
    bounds[0][axis] = Math.min(bounds[0][axis], point[axis]);
    bounds[1][axis] = Math.max(bounds[1][axis], point[axis]);
  }
}

export class LDrawGeometry {
  public readonly library: string;
  public sources: Record<string, Source> = {};
  public constructor(library: string) {
    this.library = library;
  }

  private async *visit(name: string, pose: Pose, walk: Walk): AsyncGenerator<Face> {
    const file = await resolveModel(walk.root, name);
    const key = path.relative(walk.root, file);
    recordVisit(key, walk);
    const { lines, hash } = await readModel(file, walk.artwork);
    this.sources[key] = sourceMetadata(lines, walk.artwork, { key, hash });
    yield* this.commands(lines, pose, walk);
    walk.stack.delete(key);
  }
  private async *commands(lines: string[], pose: Pose, walk: Walk): AsyncGenerator<Face> {
    for (const line of lines) {
      const tokens = parseLine(line, walk.artwork);
      if (tokens[0] === "1") {
        if (tokens.length < 15) {
          throw new GeometryError("Invalid subfile reference");
        }
        yield* this.visit(tokens.slice(14).join(" "), childPose(tokens, pose), walk);
      } else {
        const face = polygon(tokens, pose, walk);
        if (face !== null) {
          yield face;
        }
      }
    }
  }
  protected async *polygons(name: string, artwork: boolean): AsyncGenerator<Face> {
    yield* this.visit(name, identity, {
      root: await realpath(this.library),
      artwork,
      seen: new Set(),
      stack: new Set(),
      count: 0,
    });
  }
  public async bounds(name: string): Promise<Bounds> {
    const bounds: Bounds = [
      [Infinity, Infinity, Infinity],
      [-Infinity, -Infinity, -Infinity],
    ];
    for await (const { points } of this.polygons(name, false)) {
      for (const point of points) {
        expandBounds(bounds, point);
      }
    }
    if (!Number.isFinite(bounds[0][0])) {
      throw new GeometryError(`No vertices: ${name}`);
    }
    return bounds;
  }
}
