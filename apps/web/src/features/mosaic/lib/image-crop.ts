import type { MosaicCrop } from "@lego-art/shared";

export type ImageDimensions = { width: number; height: number };

// Coordinates are fractions of the oriented source image, independently per axis.
export type ImageCropRect = MosaicCrop;

export type CroppedPhoto = { file: File; crop: ImageCropRect };

export type CropCorner =
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right";

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.max(minimum, Math.min(maximum, value));

export function centeredCrop(
  { width, height }: ImageDimensions,
  aspect = 1,
): ImageCropRect {
  const cropWidth = Math.min(width, height * aspect);
  const cropHeight = cropWidth / aspect;
  return {
    x: (width - cropWidth) / (2 * width),
    y: (height - cropHeight) / (2 * height),
    width: cropWidth / width,
    height: cropHeight / height,
  };
}

// Preserve the selected center and area where possible, then fit inside the
// oriented source. Changing the canvas never stretches the source image.
export function adaptCrop(
  crop: ImageCropRect,
  image: ImageDimensions,
  aspect: number,
): ImageCropRect {
  const centerX = (crop.x + crop.width / 2) * image.width;
  const centerY = (crop.y + crop.height / 2) * image.height;
  const desiredWidth = Math.sqrt(
    crop.width * image.width * crop.height * image.height * aspect,
  );
  const width = Math.min(
    desiredWidth,
    2 * Math.min(centerX, image.width - centerX),
    2 * Math.min(centerY, image.height - centerY) * aspect,
  );
  const height = width / aspect;
  return {
    x: (centerX - width / 2) / image.width,
    y: (centerY - height / 2) / image.height,
    width: width / image.width,
    height: height / image.height,
  };
}

export function moveCrop(
  crop: ImageCropRect,
  image: ImageDimensions,
  dx: number,
  dy: number,
): ImageCropRect {
  return {
    ...crop,
    x: clamp(crop.x + dx / image.width, 0, 1 - crop.width),
    y: clamp(crop.y + dy / image.height, 0, 1 - crop.height),
  };
}

export function resizeCrop(
  crop: ImageCropRect,
  image: ImageDimensions,
  corner: CropCorner,
  dx: number,
  dy: number,
): ImageCropRect {
  const left = corner.endsWith("left");
  const top = corner.startsWith("top");
  const anchorX = (crop.x + (left ? crop.width : 0)) * image.width;
  const anchorY = (crop.y + (top ? crop.height : 0)) * image.height;
  const horizontal = dx * (left ? -1 : 1);
  const aspect = (crop.width * image.width) / (crop.height * image.height);
  const vertical = dy * (top ? -1 : 1) * aspect;
  const delta =
    Math.abs(horizontal) >= Math.abs(vertical) ? horizontal : vertical;
  const maximum = Math.min(
    left ? anchorX : image.width - anchorX,
    (top ? anchorY : image.height - anchorY) * aspect,
  );
  const minimum = Math.min(image.width, image.height * aspect) * 0.1;
  const side = clamp(
    crop.width * image.width + delta,
    Math.min(minimum, maximum),
    maximum,
  );
  return {
    x: (anchorX - (left ? side : 0)) / image.width,
    y: (anchorY - (top ? side / aspect : 0)) / image.height,
    width: side / image.width,
    height: side / aspect / image.height,
  };
}
