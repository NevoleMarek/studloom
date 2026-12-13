import { crc32 } from "node:zlib";
import sharp from "sharp";
import { GenerationError } from "./errors";
import { OversizedImageError } from "./oversized-image";
import type { MosaicCrop } from "@lego-art/shared";
import type { Dimensions } from "./board";

export interface Raster {
  width: number;
  height: number;
  data: Uint8Array;
}

const maximumPixels = 16_000_000;
const validFormats = new Set(["jpeg", "png", "webp"]);
const fixedScale = 2 ** 22;

function checkMetadata(
  bytes: Uint8Array,
  metadata: { format: string; width: number; height: number },
) {
  const { format, width, height } = metadata;
  if (!validFormats.has(format)) {
    throw new GenerationError("Upload a valid JPEG, PNG, or WebP image.");
  }
  if (width * height > maximumPixels) {
    throw new OversizedImageError();
  }
  if (format === "png") {
    verifyPng(bytes);
  }
}
async function specialChannels(
  input: ReturnType<typeof sharp>,
  space: "cmyk" | "grey16",
): Promise<Raster> {
  const cmyk = space === "cmyk";
  const { data, info } = await input
    .autoOrient()
    .pipelineColourspace(space)
    .toColourspace(space)
    .raw({ depth: cmyk ? "uchar" : "ushort" })
    .toBuffer({ resolveWithObject: true });
  const rgba = Buffer.alloc(info.width * info.height * 4, 255);
  const grayscale = new Uint16Array(data.buffer, data.byteOffset, Math.floor(data.byteLength / 2));
  for (let index = 0; index < rgba.length; index += 4) {
    const key = 255 - (data[index + 3] ?? 0);
    for (let channel = 0; channel < 3; channel += 1) {
      rgba[index + channel] = cmyk
        ? Math.round(((255 - (data[index + channel] ?? 0)) * key) / 255)
        : Math.min(255, grayscale[index / 4] ?? 0);
    }
  }
  return { width: info.width, height: info.height, data: rgba };
}
async function rgbaPixels(input: ReturnType<typeof sharp>): Promise<Raster> {
  const { info, data } = await input
    .autoOrient()
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data };
}
// Sharp decodes pixel data even when an ancillary chunk is corrupt or the end marker is missing.
function verifyPng(bytes: Uint8Array) {
  const chunks = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let offset = 8; offset + 8 <= bytes.length;) {
    // Pillow stops at the IEND type without checking its length, payload or checksum.
    if (chunks.getUint32(offset + 4) === 0x49_45_4e_44) {
      return;
    }
    const checksum = offset + 8 + chunks.getUint32(offset);
    if (
      checksum + 4 > bytes.length ||
      chunks.getUint32(checksum) !== crc32(bytes.subarray(offset + 4, checksum))
    ) {
      break;
    }
    offset = checksum + 4;
  }
  throw new GenerationError("Upload a valid JPEG, PNG, or WebP image.");
}

async function decode(bytes: Uint8Array): Promise<Raster> {
  try {
    const input = sharp(bytes, { limitInputPixels: false, ignoreIcc: true });
    const metadata = await input.metadata();
    checkMetadata(bytes, metadata);
    if (metadata.space === "cmyk" || (metadata.space === "grey16" && metadata.channels === 1)) {
      return await specialChannels(input, metadata.space);
    }
    return await rgbaPixels(input);
  } catch (error) {
    if (error instanceof OversizedImageError || error instanceof GenerationError) {
      throw error;
    }
    throw new GenerationError("Upload a valid JPEG, PNG, or WebP image.");
  }
}

function sampleBox(source: Raster, aspect: number, crop: MosaicCrop | null) {
  const width = (crop?.width ?? 1) * source.width;
  const height = (crop?.height ?? 1) * source.height;
  if (crop && Math.abs(width - height * aspect) > Math.min((1 + aspect) / 2, width * 0.01) + 1e-7) {
    throw new GenerationError(
      "Crop must match the mosaic aspect ratio in the oriented source image.",
    );
  }
  const span = Math.min(width, height * aspect);
  const left = (crop?.x ?? 0) * source.width + (width - span) / 2;
  const top = (crop?.y ?? 0) * source.height + (height - span / aspect) / 2;
  return [left, top, left + span, top + span / aspect] as const;
}

function sinc(number: number) {
  const angle = Math.PI * number;
  return angle === 0 ? 1 : Math.sin(angle) / angle;
}

function weights(input: number, output: number, [start, end]: readonly [number, number]) {
  // Pillow passes the crop box to its resampler as four C floats. The
  // Separable filter uses 22-bit coefficients and rounds after each pass.
  const step = (Math.fround(end) - Math.fround(start)) / output;
  const filter = Math.max(1, step);
  return Array.from({ length: output }, (unused, index) => {
    const center = Math.fround(start) + (index + 0.5) * step;
    const first = Math.max(0, Math.floor(center - 3 * filter + 0.5));
    const last = Math.min(input, Math.floor(center + 3 * filter + 0.5));
    const kernel = Array.from({ length: last - first }, (sample, offset) => {
      const distance = (offset + first - center + 0.5) / filter;
      return distance < -3 || distance >= 3 ? 0 : sinc(distance) * sinc(distance / 3);
    });
    const sum = kernel.reduce((total, weight) => total + weight, 0);
    return {
      first,
      kernel: kernel.map(
        (weight) => Math.sign(weight) * Math.round(Math.abs((weight / sum) * fixedScale)),
      ),
    };
  });
}

interface ReadChannel {
  source: Uint8Array;
  offset: number;
  stride: number;
}
interface WriteChannel {
  output: Uint8Array;
  dest: number;
}
function filterChannels(
  { source, offset, stride }: ReadChannel,
  kernel: number[],
  { output, dest }: WriteChannel,
) {
  for (let channel = 0; channel < 4; channel += 1) {
    let total = fixedScale / 2;
    let position = offset + channel;
    for (const coefficient of kernel) {
      total += coefficient * (source[position] ?? 0);
      position += stride;
    }
    output[dest + channel] = Math.min(255, Math.max(0, Math.floor(total / fixedScale)));
  }
}

function resampleRows(
  source: Raster,
  horizontal: ReturnType<typeof weights>,
  { firstRow, lastRow, width }: { firstRow: number; lastRow: number; width: number },
) {
  const rows = new Uint8Array((lastRow - firstRow) * width * 4);
  for (let row = firstRow; row < lastRow; row += 1) {
    for (const [column, { first, kernel }] of horizontal.entries()) {
      filterChannels(
        { source: source.data, offset: (row * source.width + first) * 4, stride: 4 },
        kernel,
        { output: rows, dest: ((row - firstRow) * width + column) * 4 },
      );
    }
  }
  return rows;
}
function resampleColumns(
  rows: Uint8Array,
  vertical: ReturnType<typeof weights>,
  { width, height, firstRow }: Dimensions & { firstRow: number },
) {
  const output = new Uint8Array(width * height * 4);
  for (const [row, { first, kernel }] of vertical.entries()) {
    for (let column = 0; column < width; column += 1) {
      filterChannels(
        { source: rows, offset: ((first - firstRow) * width + column) * 4, stride: width * 4 },
        kernel,
        { output, dest: (row * width + column) * 4 },
      );
    }
  }
  return output;
}
function resample(
  source: Raster,
  { width, height }: Dimensions,
  box: readonly [number, number, number, number],
) {
  const [left, top, right, bottom] = box;
  const horizontal = weights(source.width, width, [left, right]);
  const vertical = weights(source.height, height, [top, bottom]);
  const firstRow = vertical[0]?.first ?? 0;
  const lastKernel = vertical.at(-1);
  const lastRow = lastKernel ? lastKernel.first + lastKernel.kernel.length : source.height;
  const rows = resampleRows(source, horizontal, { firstRow, lastRow, width });
  return resampleColumns(rows, vertical, { width, height, firstRow });
}

function premultiply(data: Uint8Array) {
  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3] ?? 255;
    if (alpha < 255) {
      for (let channel = index; channel < index + 3; channel += 1) {
        data[channel] = Math.round(((data[channel] ?? 0) * alpha) / 255);
      }
    }
  }
}
function overWhite(rgba: Uint8Array, premultiplied: boolean) {
  const rgb = new Uint8Array((rgba.length / 4) * 3);
  for (let index = 0; index < rgb.length / 3; index += 1) {
    const alpha = rgba[index * 4 + 3] ?? 0;
    for (let channel = 0; channel < 3; channel += 1) {
      const raw = rgba[index * 4 + channel] ?? 0;
      const color =
        premultiplied && alpha > 0 && alpha < 255
          ? Math.min(255, Math.floor((raw * 255) / alpha))
          : raw;
      rgb[index * 3 + channel] = Math.round((color * alpha + 255 * (255 - alpha)) / 255);
    }
  }
  return rgb;
}
export async function sampleImage(
  bytes: Uint8Array,
  output: Dimensions,
  crop: MosaicCrop | null,
): Promise<Raster> {
  const source = await decode(bytes);
  const box = sampleBox(source, output.width / output.height, crop);
  const unchanged =
    source.width === output.width &&
    source.height === output.height &&
    box[0] === 0 &&
    box[1] === 0 &&
    box[2] === source.width &&
    box[3] === source.height;
  if (unchanged) {
    return { ...output, data: overWhite(source.data, false) };
  }
  premultiply(source.data);
  return { ...output, data: overWhite(resample(source, output, box), true) };
}
