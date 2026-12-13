import sharp from "sharp";
import type { Bounds, Face } from "./ldraw";
import { GeometryError } from "./errors";

type PixelPoint = [number, number];
interface Raster {
  data: Buffer;
  width: number;
  height: number;
}
const pixelsPerStud = 256;
function intersections(vertices: PixelPoint[], row: number): number[] {
  const result: number[] = [];
  for (const [index, [x1, y1]] of vertices.entries()) {
    const next = vertices[(index + 1) % vertices.length];
    if (next !== undefined && row >= Math.min(y1, next[1]) && row <= Math.max(y1, next[1])) {
      if (y1 === next[1]) {
        result.push(x1, next[0]);
      } else {
        result.push(x1 + ((next[0] - x1) * (row - y1)) / (next[1] - y1));
      }
    }
  }
  return result;
}
function paintPolygon(raster: Raster, vertices: PixelPoint[], color: Buffer) {
  const rows = vertices.map((point) => point[1]);
  const bottom = Math.min(raster.height - 1, Math.max(...rows));
  for (let row = Math.max(0, Math.min(...rows)); row <= bottom; row += 1) {
    const edges = intersections(vertices, row);
    const left = Math.max(0, Math.round(Math.min(...edges)));
    const right = Math.min(raster.width - 1, Math.round(Math.max(...edges)));
    if (left <= right) {
      raster.data.fill(
        color,
        3 * (row * raster.width + left),
        3 * (row * raster.width + right + 1),
      );
    }
  }
}
const sampleSize = pixelsPerStud / 4;
function sample(raster: Raster, left: number, top: number) {
  const sums = [0, 0, 0];
  for (let row = top; row < top + sampleSize; row += 1) {
    for (let col = left; col < left + sampleSize; col += 1) {
      const offset = (row * raster.width + col) * 3;
      for (const channel of [0, 1, 2] as const) {
        sums[channel] = (sums[channel] ?? 0) + raster.data.readUInt8(offset + channel);
      }
    }
  }
  return Buffer.from(sums.map((sum) => Math.round(sum / (sampleSize * sampleSize))))
    .toString("hex")
    .toUpperCase();
}
function dimensions(bounds: Bounds) {
  const [lower, upper] = bounds;
  const width = Math.round((upper[0] - lower[0]) / 20);
  const height = Math.round((upper[2] - lower[2]) / 20);
  if (width < 1 || width > 4 || height < 1 || height > 4) {
    throw new GeometryError("Artwork exceeds reviewed tile footprint");
  }
  return { width, height };
}
export async function rasterize(
  bounds: Bounds,
  faces: Face[],
  colors: { base: string; codes: Map<string, string> },
) {
  const { width, height } = dimensions(bounds);
  const raster: Raster = {
    width: width * pixelsPerStud,
    height: height * pixelsPerStud,
    data: Buffer.alloc(width * height * pixelsPerStud ** 2 * 3, Buffer.from(colors.base, "hex")),
  };
  for (const { points, color } of faces) {
    const rgb = color === "16" ? colors.base : (colors.codes.get(color) ?? color.slice(3));
    const vertices = points.map(([column, _height, depth]): PixelPoint => [
      Math.trunc(((column - bounds[0][0]) * pixelsPerStud) / 20),
      raster.height - 1 - Math.trunc(((depth - bounds[0][2]) * pixelsPerStud) / 20),
    ]);
    paintPolygon(raster, vertices, Buffer.from(rgb, "hex"));
  }
  const samples = Array.from({ length: width * height * 16 }, (_unused, index) =>
    sample(
      raster,
      (index % (width * 4)) * sampleSize,
      Math.floor(index / (width * 4)) * sampleSize,
    ),
  );
  const png = await sharp(raster.data, {
    raw: { width: raster.width, height: raster.height, channels: 3 },
  })
    .resize(width * 128, height * 128, { kernel: "lanczos3" })
    .png()
    .toBuffer();
  return { width, height, samples, png };
}
