import type { MosaicPlacement } from "../lib/mosaic-types";
import { type PDFImage, type PDFPage } from "pdf-lib";
import { FRAME, HEX } from "./build-guide-pdf-page";
import {
  GUIDE_COS,
  fitIsometric,
  type IsometricScene,
} from "./isometric-geometry";
import { guidePitch } from "./build-guide-camera";
import { type GuideRegion } from "./build-guide-plan";
import { intersects, type GuideRaster } from "./build-guide-pdf-raster";
import { type createBoardMarks } from "./build-guide-pdf-board-marks";

export function createBoardRenderer(
  rendering: GuideRaster,
  artwork: IsometricScene,
  placements: MosaicPlacement[],
  maxRise: number,
  drawMarks: ReturnType<typeof createBoardMarks>,
) {
  const { canvas, overlay, raster, encode, check, yieldIfNeeded } = rendering;
  // The finished scene begins with the foundation, followed by placements in input order.
  const pieceInstances = new Map(
    placements.map((piece, index) => [piece.id, artwork.instances[index + 1]]),
  );
  // Each step adds geometry to the same camera and z-buffer for this window.
  // Keep the previous JPEG layers as PDF image references. A periodic full frame
  // bounds the number of layers a PDF viewer must paint to display one page.
  const patchCanvas = document.createElement("canvas");
  let activeRegion: GuideRegion | undefined;
  type BoardLayer = {
    image: PDFImage;
    left: number;
    top: number;
    width: number;
    height: number;
  };
  let layers: BoardLayer[] = [];
  let crossingPieces: MosaicPlacement[] = [];
  // Every stud-aligned camera of the same dimensions has the same empty plate.
  // Share it across pages and only encode the rectangle occupied by pieces.
  const foundations = new Map<string, PDFImage>();
  const board = async (
    target: PDFPage,
    pieces: MosaicPlacement[],
    region: GuideRegion,
    window: GuideRegion,
    current?: MosaicPlacement[],
    anchor?: MosaicPlacement,
  ) => {
    check();
    const zoomed = region !== window;
    const headroom = region.y === window.y ? maxRise : 0;
    const scale = guidePitch(region, FRAME, headroom);
    const heightStuds = region.height * GUIDE_COS + headroom;
    const bottom = FRAME.bottom + (FRAME.height - heightStuds * scale) / 2;
    const x = FRAME.left + (FRAME.width - region.width * scale) / 2;
    const continuing = !!current && activeRegion === region;
    const bounds = {
      minX: region.x,
      minY: region.y * GUIDE_COS - headroom,
      maxX: region.x + region.width,
      maxY: (region.y + region.height) * GUIDE_COS,
    };
    const instances = pieces
      .map((piece) => pieceInstances.get(piece.id)!)
      .filter(intersects(bounds));
    const scene = { ...artwork, instances, bounds, outlinePieces: true };
    // Render each window at 300 dpi at its printed size.
    const pixelsPerStud = (scale * 300) / 72;
    const width = Math.ceil(region.width * pixelsPerStud),
      height = Math.ceil(heightStuds * pixelsPerStud);
    if (!continuing) {
      layers = [];
      crossingPieces = [];
      canvas.width = overlay.width = width;
      canvas.height = overlay.height = height;
    }
    activeRegion = current ? region : undefined;
    const frame = await raster(scene, width, height, continuing);
    const context = overlay.getContext("2d");
    const background = canvas.getContext("2d", { willReadFrequently: true });
    if (!background || !context)
      throw new Error("PDF rendering needs browser canvas support.");
    if (!continuing) {
      background.fillStyle = `#${HEX.paper}`;
      background.fillRect(0, 0, width, height);
      const sx = width / region.width,
        sy = height / heightStuds;
      background.fillStyle = `#${HEX.foundation}`;
      background.fillRect(
        0,
        headroom * sy,
        width,
        region.height * GUIDE_COS * sy,
      );
      background.strokeStyle = "#AEB8A6";
      background.lineWidth = Math.max(0.55, sx * 0.025);
      for (let row = 0; row < region.height; row++) {
        for (let col = 0; col < region.width; col++) {
          background.beginPath();
          background.ellipse(
            (col + 0.5) * sx,
            (headroom + (row + 0.5) * GUIDE_COS) * sy,
            0.29 * sx,
            0.29 * GUIDE_COS * sy,
            0,
            0,
            Math.PI * 2,
          );
          background.stroke();
        }
        if (row % 16 === 0) {
          check();
          await yieldIfNeeded();
        }
      }
    }
    if (!continuing && zoomed) {
      const key = [region.width, region.height, width, height, headroom].join(
        "/",
      );
      let image = foundations.get(key);
      if (!image) {
        image = await encode(canvas, false, 0.8);
        foundations.set(key, image);
      }
      layers.push({ image, left: 0, top: 0, width, height });
    }
    let left = 0,
      top = 0,
      right = width,
      lower = height;
    if ((continuing || zoomed) && layers.length < 32) {
      const fit = fitIsometric(scene.bounds, width, height);
      left = width;
      top = height;
      right = lower = 0;
      for (const instance of scene.instances) {
        const b = instance.mesh.bounds;
        left = Math.min(left, (b.minX + instance.x) * fit.scale + fit.x);
        right = Math.max(right, (b.maxX + instance.x) * fit.scale + fit.x);
        top = Math.min(top, (b.minY + instance.y) * fit.scale + fit.y);
        lower = Math.max(lower, (b.maxY + instance.y) * fit.scale + fit.y);
      }
      // Include silhouette pixels and align JPEG blocks with the full frame.
      left = Math.max(0, Math.floor((left - 2) / 16) * 16);
      top = Math.max(0, Math.floor((top - 2) / 16) * 16);
      right = Math.min(width, Math.ceil((right + 2) / 16) * 16);
      lower = Math.min(height, Math.ceil((lower + 2) / 16) * 16);
    } else layers = [];
    const patchWidth = right - left,
      patchHeight = lower - top;
    if (patchWidth > 0 && patchHeight > 0) {
      const pixels = new ImageData(
        new Uint8ClampedArray(frame.pixels.buffer as ArrayBuffer),
        width,
        height,
      );
      let source = canvas;
      if (!continuing) {
        context.putImageData(pixels, 0, 0);
        background.drawImage(overlay, 0, 0);
        // Seed the uncovered pixels once. Later patches can be encoded straight
        // from the retained color buffer, including gaps around round pieces.
        if (current)
          frame.pixels.set(background.getImageData(0, 0, width, height).data);
      }
      if (patchWidth === width && patchHeight === height) {
        if (continuing) background.putImageData(pixels, 0, 0);
      } else {
        patchCanvas.width = patchWidth;
        patchCanvas.height = patchHeight;
        const patch = patchCanvas.getContext("2d");
        if (!patch)
          throw new Error("PDF rendering needs browser canvas support.");
        patch.putImageData(
          pixels,
          -left,
          -top,
          left,
          top,
          patchWidth,
          patchHeight,
        );
        source = patchCanvas;
      }
      layers.push({
        image: await encode(source, false, zoomed ? 0.8 : 0.91),
        left,
        top,
        width: patchWidth,
        height: patchHeight,
      });
    }
    const printX = (region.width * scale) / width,
      printY = (heightStuds * scale) / height;
    for (const layer of layers)
      target.drawImage(layer.image, {
        x: x + layer.left * printX,
        y: bottom + (height - layer.top - layer.height) * printY,
        width: layer.width * printX,
        height: layer.height * printY,
      });
    await drawMarks(target, {
      region,
      x,
      bottom,
      scale,
      zoomed,
      pieces,
      crossingPieces,
      current,
      anchor,
    });
  };
  return {
    draw: board,
    continuesRegion: (region: GuideRegion) => activeRegion === region,
  };
}
