import type { CroppedPhoto } from "../lib/image-crop";
import type { MosaicResponse, TileCatalogEntry } from "../lib/mosaic-types";
import { FRAME, PAGE, mm, type GuidePage } from "./build-guide-pdf-page";
import type { GuideRaster } from "./build-guide-pdf-raster";

export async function drawPhotoPage(
  layout: GuidePage,
  rendering: GuideRaster,
  mosaic: MosaicResponse,
  photo: CroppedPhoto,
) {
  const { check, canvas, encode } = rendering;
  const { page } = layout;
  check();
  const { file, crop } = photo;
  const source = await createImageBitmap(file, {
    imageOrientation: "from-image",
  });
  try {
    check();
    // Match the generator's inscribed sampling box in EXIF-oriented pixels.
    const aspect = mosaic.width / mosaic.height;
    const cropWidth = source.width * crop.width;
    const cropHeight = source.height * crop.height;
    const sw = Math.min(cropWidth, cropHeight * aspect);
    const sh = sw / aspect;
    const sx = source.width * crop.x + (cropWidth - sw) / 2;
    const sy = source.height * crop.y + (cropHeight - sh) / 2;
    const width = Math.min(
      FRAME.width,
      (PAGE.height - 2 * FRAME.bottom) * aspect,
    );
    const height = width / aspect;
    const scale = Math.min(1, (width * 300) / (72 * sw));
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("PDF rendering needs browser canvas support.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    const image = await encode(canvas, false);
    page().drawImage(image, {
      x: (PAGE.width - width) / 2,
      y: (PAGE.height - height) / 2,
      width,
      height,
    });
  } finally {
    source.close();
  }
}

export function drawArtworkCredits(
  layout: GuidePage,
  catalog: Map<string, TileCatalogEntry>,
  representatives: ReadonlyMap<string, unknown>,
) {
  const { page, text, regular, serif } = layout;
  const credits = new Map<string, string>();
  for (const entry of catalog.values())
    if (representatives.has(`${entry.part_id}:${entry.color_id}`))
      for (const source of entry.artwork?.sources ?? [])
        credits.set(
          source.sha256,
          `${source.path} - ${source.author} - ${source.license}`,
        );
  if (credits.size) {
    let target = page(),
      y = mm(145);
    text(target, "Artwork sources", FRAME.left, mm(165), 30, serif);
    for (const credit of credits.values()) {
      let line = "";
      for (const word of credit.split(" ")) {
        if (regular.widthOfTextAtSize(`${line} ${word}`, 8.18) > FRAME.width) {
          text(target, line, FRAME.left, y, 8.18);
          y -= 13;
          line = word;
        } else line += (line ? " " : "") + word;
        if (y < mm(25)) {
          target = page();
          y = mm(160);
        }
      }
      text(target, line, FRAME.left, y, 8.18);
      y -= 22;
    }
    text(
      target,
      "library.ldraw.org / creativecommons.org/licenses/by/4.0/",
      FRAME.left,
      mm(15),
      8.18,
      regular,
      true,
    );
  }
}
