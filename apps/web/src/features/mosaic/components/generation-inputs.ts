import { uploadIssue } from "./use-photo-source";
import { entryKey, isReady } from "./basic-selection";
import type { ImageCropRect } from "../lib/image-crop";
import type { PieceTypeMask } from "../lib/piece-type-mask";
import type { FillStrategy, TileCatalogEntry } from "../lib/mosaic-types";
export type Generation = {
  file: File;
  size: number;
  colorId: number;
  width: number;
  height: number;
  allowed: string[];
  cap: number | null;
  crop: ImageCropRect;
  pieceTypeMask: PieceTypeMask;
  fillStrategy: FillStrategy;
  readyAt: number;
};

type GenerationSnapshot = Omit<Generation, "readyAt">;

export function matchesSnapshot(
  job: Generation | null,
  next: GenerationSnapshot,
) {
  if (!job) return false;
  const allowed = new Set(job.allowed);
  return (
    job.file === next.file &&
    job.size === next.size &&
    job.colorId === next.colorId &&
    job.width === next.width &&
    job.height === next.height &&
    job.cap === next.cap &&
    job.fillStrategy === next.fillStrategy &&
    job.crop.x === next.crop.x &&
    job.crop.y === next.crop.y &&
    job.crop.width === next.crop.width &&
    job.crop.height === next.crop.height &&
    job.pieceTypeMask.cells === next.pieceTypeMask.cells &&
    allowed.size === next.allowed.length &&
    next.allowed.every((key) => allowed.has(key))
  );
}

export const GENERATION_DEBOUNCE_MS = 300;

export type GenerationInputs = {
  file: File | null;
  size: string;
  colorId: number;
  width: number;
  height: number;
  limitCopies: boolean;
  capInput: string;
  crop: ImageCropRect | null;
  pieceTypeMask: PieceTypeMask;
  fillStrategy: FillStrategy;
};
type ValidationIssue = { message: string; field: string };

export function repetitionIssue({
  limitCopies,
  width,
  height,
  capInput,
}: Pick<
  GenerationInputs,
  "width" | "height" | "limitCopies" | "capInput"
>): ValidationIssue | null {
  const cap = Number(capInput);
  return limitCopies &&
    (!/^\d+$/.test(capInput) || cap < 1 || cap > width * height)
    ? {
        message: `Enter a whole number from 1 to ${width * height}.`,
        field: "copy-limit",
      }
    : null;
}

export function validateGeneration(
  inputs: GenerationInputs,
  selection: TileCatalogEntry[],
): GenerationSnapshot | { issue: ValidationIssue } {
  const { file, size, limitCopies, capInput } = inputs;
  if (!file)
    return { issue: { message: "Choose a photo first.", field: "photo" } };
  const photoError = uploadIssue(file);
  if (photoError) return { issue: { message: photoError, field: "photo" } };
  if (!["32", "48"].includes(size))
    return {
      issue: {
        message: "Choose a supported baseplate size.",
        field: "baseplate",
      },
    };
  if (!inputs.crop)
    return {
      issue: {
        message: "Wait for the image to load, or choose another image.",
        field: "photo",
      },
    };
  const issue = repetitionIssue(inputs);
  if (issue) return { issue };
  if (!selection.length || !selection.every(isReady))
    return {
      issue: {
        message: selection.length
          ? "Select only generation-ready parts and colors."
          : "Select at least one generation-ready part and color.",
        field: "selection",
      },
    };
  return {
    file,
    fillStrategy: inputs.fillStrategy,
    size: Number(size),
    colorId: inputs.colorId,
    width: inputs.width,
    height: inputs.height,
    allowed: selection.map(entryKey),
    cap: limitCopies ? Number(capInput) : null,
    crop: inputs.crop,
    pieceTypeMask: { ...inputs.pieceTypeMask },
  };
}
