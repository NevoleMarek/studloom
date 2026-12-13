import { type PDFDocument } from "pdf-lib";
import {
  GUIDE_ANGLE_DEGREES,
  type IsometricScene,
  type Bounds,
} from "./isometric-geometry";
import { type GuideRaster, intersects } from "./build-guide-pdf-raster";
import { mm, PAGE, type GuidePage } from "./build-guide-pdf-page";
import { coverDetailBounds } from "./build-guide-camera";
import { prepareCoverTitle } from "./build-guide-cover";

const coverPaper = "F4EFE4";

export async function createGuideCovers(
  pdf: PDFDocument,
  layout: GuidePage,
  rendering: GuideRaster,
  artwork: IsometricScene,
  title?: string,
  signal?: AbortSignal,
) {
  const { page } = layout;
  const { canvas, raster, put, encode } = rendering;
  const bounds = {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
  };
  for (const { mesh, x, y } of artwork.instances) {
    bounds.minX = Math.min(bounds.minX, mesh.bounds.minX + x);
    bounds.maxX = Math.max(bounds.maxX, mesh.bounds.maxX + x);
    bounds.minY = Math.min(bounds.minY, mesh.bounds.minY + y);
    bounds.maxY = Math.max(bounds.maxY, mesh.bounds.maxY + y);
  }
  const artworkWidth = bounds.maxX - bounds.minX,
    artworkHeight = bounds.maxY - bounds.minY;
  const coverTitle = await prepareCoverTitle(pdf, title, signal);
  const gap = coverTitle ? mm(5.3) : 0;
  const titleHeight = coverTitle?.height ?? 0;
  const availableHeight = PAGE.height - mm(7.5 + 7.65) - titleHeight - gap;
  const coverFrame = { width: mm(245), height: availableHeight };
  const coverPitch = Math.min(
    coverFrame.width / artworkWidth,
    availableHeight / artworkHeight,
  );
  const drawCover = async (view: Bounds, pitch: number) => {
    const printWidth = (view.maxX - view.minX) * pitch,
      printHeight = (view.maxY - view.minY) * pitch;
    const pixelWidth = Math.ceil((printWidth * 180) / 72);
    const pixelHeight = Math.ceil((printHeight * 180) / 72);
    const instances = artwork.instances.filter(intersects(view));
    const frame = await raster(
      { ...artwork, instances, bounds: view },
      pixelWidth,
      pixelHeight,
    );
    put(canvas, frame.pixels, pixelWidth, pixelHeight);
    const coverArt = await encode(canvas, true);
    const target = page(coverPaper);
    const bottom = coverTitle
      ? mm(7.65) + (availableHeight - printHeight) / 2
      : (PAGE.height - printHeight) / 2;
    target.drawImage(coverArt, {
      x: (PAGE.width - printWidth) / 2,
      y: bottom + titleHeight + gap,
      width: printWidth,
      height: printHeight,
    });
    coverTitle?.draw(target, bottom);
  };
  await drawCover(bounds, coverPitch);
  return async (
    start: { x: number; y: number },
    id: string,
    revision: string,
  ) => {
    const scaleVsFront = 4;
    const detailPitch = coverPitch * scaleVsFront;
    const detail = coverDetailBounds(bounds, start, coverFrame, detailPitch);
    pdf.setSubject(
      JSON.stringify({
        mosaic: id,
        revision,
        coverDetail: {
          projection: "guide",
          degrees: GUIDE_ANGLE_DEGREES,
          focalStud: start,
          projectedStudBounds: detail,
          scaleVsFront,
        },
      }),
    );
    await drawCover(detail, detailPitch);
  };
}
