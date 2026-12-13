import { Buffer } from "node:buffer";
import { bufferToFormData } from "hono/utils/buffer";
import type { ZodType } from "zod";
import { pieceTypeMaskSchema } from "@lego-art/shared";
import { AppError } from "@api/app/errors";
import { MosaicRequestError } from "./errors";

export const MIB = 1024 * 1024;
const maxUpload = 25 * MIB;
const overhead = 128 * 1024;
const uploadLimit = "Upload must be 25 MiB or smaller.";

export async function boundedBody(request: Request, max: number, message: string) {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const stream: AsyncIterable<Uint8Array> | null = request.body;
  if (stream) {
    for await (const chunk of stream) {
      size += chunk.length;
      if (size > max) {
        throw new AppError(413, message);
      }
      chunks.push(chunk);
    }
  }
  return Buffer.concat(chunks, size);
}

// Strict integer fields reject floating-point JSON tokens such as 32.0, even when
// The numeric value is integral. The reviver sees the original token in Bun.
const strictIntegers = new Set([
  "width",
  "height",
  "x",
  "y",
  "c",
  "color_id",
  "quantity",
  "baseplate_color_id",
]);
function preserveIntegerTokens(
  key: string,
  value: unknown,
  context?: { source?: string },
): unknown {
  if (
    strictIntegers.has(key) &&
    typeof value === "number" &&
    /[.e]/iu.test(context?.source ?? "")
  ) {
    return context?.source;
  }
  return value;
}

export function parseBody<Value>(
  raw: string | Uint8Array,
  schema: ZodType<Value>,
  message: string,
) {
  let data: unknown;
  try {
    const json =
      typeof raw === "string"
        ? raw
        : new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw);
    data = JSON.parse(json, preserveIntegerTokens);
  } catch {
    throw new MosaicRequestError(message);
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new MosaicRequestError(message);
  }
  return parsed.data;
}

function readMask(raw: ReturnType<FormData["get"]>, width: number, height: number) {
  if (raw === null) {
    return null;
  }
  if (typeof raw !== "string") {
    throw new MosaicRequestError("piece_type_mask must be a JSON text field.");
  }
  if (Buffer.byteLength(raw) > overhead) {
    throw new MosaicRequestError("Supply multipart image and optional piece_type_mask fields.");
  }
  const mask = parseBody(
    raw,
    pieceTypeMaskSchema,
    "piece_type_mask needs integer width/height and exactly width × height cells using 0 (Any), 1 (Tile), 2 (Plate), or 3 (Brick).",
  );
  if (mask.width !== width || mask.height !== height) {
    throw new MosaicRequestError("piece_type_mask dimensions must match the mosaic dimensions.");
  }
  return mask;
}

export async function readUpload(request: Request, width: number, height: number) {
  const type = request.headers.get("content-type") ?? "";
  if (type.split(";")[0]?.trim().toLowerCase() !== "multipart/form-data") {
    return { bytes: await boundedBody(request, maxUpload, uploadLimit), mask: null };
  }
  const form = await readForm(request, type);
  const image = imageField(form);
  return {
    bytes: new Uint8Array(await image.arrayBuffer()),
    mask: readMask(form.get("piece_type_mask"), width, height),
  };
}

async function readForm(request: Request, type: string) {
  const body = await boundedBody(
    request,
    maxUpload + overhead,
    "Multipart upload must fit a 25 MiB image plus 128 KiB of mask and form data.",
  );
  validateBoundaries(body, type);
  try {
    return await bufferToFormData(
      body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
      type,
    );
  } catch {
    throw new MosaicRequestError("Supply multipart image and optional piece_type_mask fields.");
  }
}

function imageField(form: FormData) {
  const names = [...form.keys()];
  if (
    new Set(names).size !== names.length ||
    names.some((name) => name !== "image" && name !== "piece_type_mask")
  ) {
    throw new MosaicRequestError("Supply one image and at most one piece_type_mask field.");
  }
  const image = form.get("image");
  if (!(image instanceof File)) {
    throw new MosaicRequestError("Supply the image as a multipart file field.");
  }
  if (image.size > maxUpload) {
    throw new AppError(413, uploadLimit);
  }
  return image;
}

function validateBoundaries(body: Buffer, type: string) {
  const match = /;\s*boundary\s*=\s*(?:"(?<quoted>[^"]+)"|(?<plain>[^;\s]+))/iu.exec(type);
  const boundary = match?.groups?.quoted ?? match?.groups?.plain;
  if (boundary === undefined || !body.includes(`\r\n--${boundary}--`)) {
    throw new MosaicRequestError("Complete the multipart image and piece_type_mask upload.");
  }
  // The first part starts the body. A third field starts after the second internal separator.
  const separator = Buffer.from(`\r\n--${boundary}\r\n`);
  const first = body.indexOf(separator);
  if (first !== -1 && body.includes(separator, first + separator.length)) {
    throw new MosaicRequestError("Supply one image and at most one piece_type_mask field.");
  }
}
