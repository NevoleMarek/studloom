import { mosaicCropSchema } from "@lego-art/shared";
import { MosaicRequestError } from "./errors";
import { readQueryFields } from "./query-fields";

export function boardSize(
  [width, height]: readonly [number, number],
  size: number | null,
  color: number | null,
): 32 | 48 {
  const board = size ?? width;
  if (size === null && (width !== height || (width !== 32 && width !== 48))) {
    throw new MosaicRequestError("Choose a square 32×32 or 48×48 stud baseplate.");
  }
  if (
    (board !== 32 && board !== 48) ||
    [width, height].some((length) => length % board !== 0 || length < board || length > 3 * board)
  ) {
    throw new MosaicRequestError(
      "Width and height must each span 1–3 whole baseplates of the chosen size.",
    );
  }
  if (color !== null && !(board === 32 ? [2, 15] : [71]).includes(color)) {
    throw new MosaicRequestError(
      "Choose white or green for 32-stud baseplates, or light bluish gray for 48-stud baseplates.",
    );
  }
  return board;
}

function cropQuery(crop: ReturnType<typeof readQueryFields>["crop"]) {
  const values = Object.values(crop);
  if (values.every((value) => value === null)) {
    return null;
  }
  if (values.includes(null)) {
    throw new MosaicRequestError("Supply crop_x, crop_y, crop_width and crop_height together.");
  }
  const result = mosaicCropSchema.safeParse(crop);
  if (!result.success) {
    throw new MosaicRequestError(
      "Crop must contain finite positive dimensions and stay inside the source image.",
    );
  }
  return result.data;
}

export function uploadQuery(query: URLSearchParams) {
  const fields = readQueryFields(query);
  const size = boardSize([fields.width, fields.height], fields.size, fields.color);
  const crop = cropQuery(fields.crop);
  if ((fields.selectionId === null) === (fields.allowed === null)) {
    throw new MosaicRequestError("Supply one selection_id or allowed palette.");
  }
  return { ...fields, size, crop };
}
