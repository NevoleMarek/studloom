import type { MosaicPlacement } from "../lib/mosaic-types";
import { type PDFPage } from "pdf-lib";
import {
  FRAME,
  PAGE,
  HEX,
  mm,
  color,
  type GuidePage,
} from "./build-guide-pdf-page";
import { type GuideRegion, type GuideWindow } from "./build-guide-plan";

export function createGuideLocators(
  layout: GuidePage,
  whole: GuideRegion,
  size: number,
) {
  const { centered, bold, right, text } = layout;
  const locator = (target: PDFPage, window: GuideWindow) => {
    const width = mm(63),
      height = mm(19),
      left = PAGE.width - FRAME.left - width,
      bottom = mm(158);
    const unit = Math.min(width / whole.width, height / whole.height);
    for (let y = 0; y < whole.height; y += size)
      for (let x = 0; x < whole.width; x += size) {
        const active =
          x >= window.region.x &&
          x < window.region.x + window.region.width &&
          y >= window.region.y &&
          y < window.region.y + window.region.height;
        target.drawRectangle({
          x: left + x * unit,
          y: bottom + (whole.height - y - size) * unit,
          width: size * unit,
          height: size * unit,
          color: color(active ? HEX.foundation : "ADB8A7"),
          borderColor: color(HEX.secondary),
          borderWidth: 0.35,
        });
        centered(
          target,
          `${String.fromCharCode(65 + y / size)}${x / size + 1}`,
          left + (x + size / 2) * unit,
          bottom + (whole.height - y - size) * unit + 2.2,
          6.4,
          bold,
        );
      }
    target.drawRectangle({
      x: left + window.region.x * unit,
      y:
        bottom + (whole.height - window.region.y - window.region.height) * unit,
      width: window.region.width * unit,
      height: window.region.height * unit,
      borderWidth: 1.5,
      borderColor: color(HEX.contour),
    });
    text(target, window.plates.join(" + "), left, mm(181), 10.91, bold);
    right(
      target,
      `${window.pieces.length.toLocaleString("en-US")} New ${window.pieces.length === 1 ? "piece" : "pieces"}`,
      PAGE.width - FRAME.left,
      mm(181),
      8.18,
    );
  };
  const drawStepLocator = (
    target: PDFPage,
    window: GuideRegion,
    region: GuideRegion,
    pieces: MosaicPlacement[],
  ) => {
    const unit = Math.min(mm(36) / whole.width, mm(14) / whole.height);
    const left = PAGE.width - FRAME.left - whole.width * unit;
    const top = FRAME.bottom - mm(3);
    const box = (area: GuideRegion) => ({
      x: left + area.x * unit,
      y: top - (area.y + area.height) * unit,
      width: area.width * unit,
      height: area.height * unit,
    });
    target.drawRectangle({
      ...box(whole),
      color: color("C2C8C1"),
    });
    target.drawRectangle({ ...box(window), color: color(HEX.under) });
    for (let y = 0; y < whole.height; y += size) {
      for (let x = 0; x < whole.width; x += size) {
        target.drawRectangle({
          ...box({ x, y, width: size, height: size }),
          borderColor: color(HEX.secondary),
          borderWidth: 0.55,
        });
      }
    }
    for (const piece of pieces)
      target.drawRectangle({ ...box(piece), color: color(HEX.ink) });
    target.drawRectangle({
      ...box(region),
      borderColor: color(HEX.contour),
      borderWidth: 1.35,
    });
  };

  return { locator, drawStepLocator };
}
