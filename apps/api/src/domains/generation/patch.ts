import type { Anchor, Dimensions } from "./board";
import type { Raster } from "./images";
import type { Candidate } from "./palette";

interface Signature {
  sums: Int32Array;
  total: Int32Array;
  energy: number;
  regions: number;
}
export interface Template {
  piece: Candidate;
  index: number;
  signature: Signature | null;
}
interface Patch extends Signature {
  pixels: Uint8Array;
}

function accumulate(
  pixels: Uint8Array,
  { width, height, regions }: Dimensions & { regions: number },
  sums: Int32Array,
) {
  let energy = 0;
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      const quadrant =
        regions === 1 ? 0 : (Number(row >= height / 2) * 2 + Number(column >= width / 2)) * 3;
      const source = (row * width + column) * 3;
      for (let channel = 0; channel < 3; channel += 1) {
        const value = pixels[source + channel] ?? 0;
        sums[quadrant + channel] = (sums[quadrant + channel] ?? 0) + value;
        energy += value * value;
      }
    }
  }
  return energy;
}
function signature(pixels: Uint8Array, width: number, height: number): Signature {
  const regions = width % 2 === 0 && height % 2 === 0 ? 4 : 1;
  const sums = new Int32Array(regions * 3);
  const total = new Int32Array(3);
  const energy = accumulate(pixels, { width, height, regions }, sums);
  for (const [index, value] of sums.entries()) {
    total[index % 3] = (total[index % 3] ?? 0) + value;
  }
  return { sums, total, energy, regions };
}
export function template(piece: Candidate, index: number, scale: number): Template {
  return {
    piece,
    index,
    signature: piece.uniform
      ? null
      : signature(piece.samples, piece.width * scale, piece.height * scale),
  };
}
export function readPatch(target: Raster, origin: Anchor, size: Dimensions): Patch {
  const stride = size.width * 3;
  const pixels = new Uint8Array(stride * size.height);
  for (let row = 0; row < size.height; row += 1) {
    const start = ((origin.row + row) * target.width + origin.column) * 3;
    pixels.set(target.data.subarray(start, start + stride), row * stride);
  }
  return { pixels, ...signature(pixels, size.width, size.height) };
}

function solidError(patch: Patch, samples: Buffer, count: number) {
  let total = patch.energy;
  for (let channel = 0; channel < 3; channel += 1) {
    const color = samples[channel] ?? 0;
    total += color * (count * color - 2 * (patch.total[channel] ?? 0));
  }
  return total;
}
function outsideBound(patch: Patch, face: Signature, budget: number) {
  // Cauchy–Schwarz gives a lower bound on squared error for each quadrant.
  // Summing these bounds can eliminate a template before checking each pixel.
  let square = 0;
  for (let index = 0; index < face.sums.length; index += 1) {
    const delta = (face.sums[index] ?? 0) - (patch.sums[index] ?? 0);
    square += delta * delta;
  }
  return square > (budget * patch.pixels.length) / (3 * patch.regions);
}
export function squaredError(patch: Patch, face: Template, limit: number) {
  const count = patch.pixels.length / 3;
  if (!face.signature) {
    return solidError(patch, face.piece.samples, count);
  }
  if (outsideBound(patch, face.signature, limit)) {
    return Infinity;
  }
  return pixelError(patch.pixels, face.piece.samples, limit);
}

function pixelError(pixels: Uint8Array, samples: Buffer, limit: number) {
  let error = 0;
  for (let index = 0; index < pixels.length; index += 1) {
    const distance = (pixels[index] ?? 0) - (samples[index] ?? 0);
    error += distance * distance;
    if (error > limit) {
      return Infinity;
    }
  }
  return error;
}
