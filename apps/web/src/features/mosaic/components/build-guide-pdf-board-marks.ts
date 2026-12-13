import type { MosaicPlacement, TileCatalogEntry } from "../lib/mosaic-types";
import { HEX, color, mm, type GuidePage } from "./build-guide-pdf-page";
import { type GuideRegion } from "./build-guide-plan";
import {
  type PDFPage,
  pushGraphicsState,
  popGraphicsState,
  moveTo,
  lineTo,
  stroke,
  setLineWidth,
  setStrokingColor,
} from "pdf-lib";
import { GUIDE_COS, GUIDE_SIN } from "./isometric-geometry";
import { drawGuideEdges, ANCHOR_INK } from "./build-guide-anchor";
import { currentPieceContour } from "./build-guide-graphics";
import { type GuideRaster } from "./build-guide-pdf-raster";

export function createBoardMarks(
  layout: GuidePage,
  rendering: GuideRaster,
  size: number,
  catalog: Map<string, TileCatalogEntry>,
) {
  const { centered, bold } = layout;
  const { check, yieldIfNeeded } = rendering;
  const drawLabels = (
    target: PDFPage,
    region: GuideRegion,
    x: number,
    y: number,
    scale: number,
  ) => {
    for (let py = region.y; py < region.y + region.height; py += size)
      for (let px = region.x; px < region.x + region.width; px += size)
        centered(
          target,
          `${String.fromCharCode(65 + Math.floor(py / size))}${Math.floor(px / size) + 1}`,
          region.height > size
            ? px === region.x
              ? x - mm(6)
              : x + region.width * scale + mm(6)
            : x + (px - region.x + size / 2) * scale,
          region.height > size
            ? y + (region.y + region.height - py - size / 2) * GUIDE_COS * scale
            : y - mm(6),
          8.2,
          bold,
        );
  };
  return async (
    target: PDFPage,
    {
      region,
      x,
      bottom,
      scale,
      zoomed,
      pieces,
      crossingPieces,
      current,
      anchor,
    }: {
      region: GuideRegion;
      x: number;
      bottom: number;
      scale: number;
      zoomed: boolean;
      pieces: MosaicPlacement[];
      crossingPieces: MosaicPlacement[];
      current?: MosaicPlacement[];
      anchor?: MosaicPlacement;
    },
  ) => {
    const screen = (px: number, py: number, z = 0) => ({
      x: x + (px - region.x) * scale,
      y:
        bottom +
        ((region.height - (py - region.y)) * GUIDE_COS + z * GUIDE_SIN) * scale,
    });
    if (current) drawGuideEdges(target, region, size, screen, anchor);
    else
      target.drawRectangle({
        x,
        y: bottom,
        width: region.width * scale,
        height: region.height * GUIDE_COS * scale,
        borderWidth: 0.35,
        borderColor: color("AEB8A6"),
      });
    for (
      let px = (Math.floor(region.x / size) + 1) * size;
      px < region.x + region.width;
      px += size
    ) {
      const start = screen(px, region.y),
        end = screen(px, region.y + region.height);
      target.drawLine({ start, end, thickness: 1.18, color: color(HEX.paper) });
      target.drawLine({
        start,
        end,
        thickness: 0.45,
        color: color(HEX.ink),
        dashArray: [2.5, 2.5],
      });
    }
    for (
      let py = (Math.floor(region.y / size) + 1) * size;
      py < region.y + region.height;
      py += size
    ) {
      const start = screen(region.x, py),
        end = screen(region.x + region.width, py);
      target.drawLine({ start, end, thickness: 1.18, color: color(HEX.paper) });
      target.drawLine({
        start,
        end,
        thickness: 0.45,
        color: color(HEX.ink),
        dashArray: [2.5, 2.5],
      });
    }
    const contour = current ? currentPieceContour(current, catalog) : [];
    if (contour.length) {
      target.pushOperators(pushGraphicsState());
      for (const [ink, thickness] of [
        [HEX.under, 2],
        [HEX.contour, 0.8],
      ] as const) {
        target.pushOperators(
          setStrokingColor(color(ink)),
          setLineWidth(thickness),
        );
        for (let offset = 0; offset < contour.length; offset += 512) {
          const path = [];
          for (const [a, b] of contour.slice(offset, offset + 512)) {
            const start = screen(a.x, a.y, a.z),
              end = screen(b.x, b.y, b.z);
            path.push(moveTo(start.x, start.y), lineTo(end.x, end.y));
          }
          target.pushOperators(...path, stroke());
          check();
          await yieldIfNeeded();
        }
      }
      target.pushOperators(popGraphicsState());
    }
    if (anchor) {
      const outline = currentPieceContour([anchor], catalog);
      for (const [ink, thickness] of [
        [color(HEX.under), 3.4],
        [ANCHOR_INK, 1.8],
      ] as const) {
        for (const [a, b] of outline) {
          target.drawLine({
            start: screen(a.x, a.y, a.z),
            end: screen(b.x, b.y, b.z),
            color: ink,
            thickness,
          });
        }
      }
    }
    if (zoomed) return;
    for (const piece of pieces) {
      if (
        piece.x < region.x ||
        piece.y < region.y ||
        piece.x + piece.width > region.x + region.width ||
        piece.y + piece.height > region.y + region.height
      )
        crossingPieces.push(piece);
    }
    for (const piece of crossingPieces) {
      const cy = Math.max(
        region.y + 0.5,
        Math.min(region.y + region.height - 0.5, piece.y + piece.height / 2),
      );
      const cx = Math.max(
        region.x + 0.5,
        Math.min(region.x + region.width - 0.5, piece.x + piece.width / 2),
      );
      const marks = [];
      if (piece.x < region.x) marks.push(screen(region.x, cy));
      if (piece.x + piece.width > region.x + region.width)
        marks.push(screen(region.x + region.width, cy));
      if (piece.y < region.y) marks.push(screen(cx, region.y));
      if (piece.y + piece.height > region.y + region.height)
        marks.push(screen(cx, region.y + region.height));
      for (const mark of marks)
        for (const offset of [-2, 2])
          target.drawLine({
            start: { x: mark.x + offset - 2, y: mark.y - 3 },
            end: { x: mark.x + offset + 2, y: mark.y + 3 },
            color: color(HEX.ink),
            thickness: 0.8,
          });
    }
    if (!current) drawLabels(target, region, x, bottom, scale);
  };
}
