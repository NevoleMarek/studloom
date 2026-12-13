import type { MosaicResponse } from "./mosaic-types";

export function physicalBaseplateSize({
  baseplate_size,
  width,
  height,
}: Pick<MosaicResponse, "baseplate_size" | "width" | "height">) {
  if (
    baseplate_size === null &&
    width === height &&
    (width === 32 || width === 48)
  )
    return width;
  return baseplate_size;
}
