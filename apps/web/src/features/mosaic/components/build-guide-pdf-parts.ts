import type {
  MosaicPlacement,
  MosaicResponse,
  TileCatalogEntry,
} from "../lib/mosaic-types";
import { type PDFImage, type PDFPage } from "pdf-lib";
import { FRAME, PAGE, mm, type GuidePage } from "./build-guide-pdf-page";
import { type GuideRaster } from "./build-guide-pdf-raster";
import { buildIsometricScene } from "./isometric-geometry";
import {
  INVENTORY_COLUMNS,
  fitGuideThumbnail,
  inventoryPages,
} from "./build-guide-graphics";
import { guideInventory, MAX_GUIDE_STEP_TYPES } from "./build-guide-plan";

type Thumbnail = { image: PDFImage; aspect: number };
export async function createPartsPages(
  layout: GuidePage,
  rendering: GuideRaster,
  catalog: Map<string, TileCatalogEntry>,
  representatives: Map<string, MosaicPlacement>,
  mosaic: MosaicResponse,
) {
  const { canvas, overlay, raster, put, encode } = rendering;
  const { page, text, bold, serif, regular, right, centered } = layout;
  const thumbnails = new Map<string, Thumbnail>();
  for (const [key, sample] of representatives) {
    const quarter = sample.rotation === 90 || sample.rotation === 270;
    const piece = {
      ...sample,
      x: 0,
      y: 0,
      z: 0,
      rotation: 0 as const,
      width: quarter ? sample.height : sample.width,
      height: quarter ? sample.width : sample.height,
    };
    const scene = buildIsometricScene(
      {
        ...mosaic,
        width: piece.width,
        height: piece.height,
        baseplate_size: null,
        placements: [piece],
      },
      catalog,
      { omitBase: true },
    );
    const bounds = scene.instances[0].mesh.bounds;
    const padding =
      Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) * 0.025;
    scene.bounds = {
      minX: bounds.minX - padding,
      minY: bounds.minY - padding,
      maxX: bounds.maxX + padding,
      maxY: bounds.maxY + padding,
    };
    const aspect =
      (scene.bounds.maxX - scene.bounds.minX) /
      (scene.bounds.maxY - scene.bounds.minY);
    const width = Math.round(600 * Math.min(1, aspect)),
      height = Math.round(600 * Math.min(1, 1 / aspect));
    const frame = await raster({ ...scene, shadeRims: true }, width, height);
    const context = put(canvas, frame.pixels, width, height);
    const silhouette = put(overlay, frame.pixels, width, height);
    silhouette.globalCompositeOperation = "source-in";
    const entry = catalog.get(key)!;
    const channels = entry
      .rgb!.match(/.{2}/g)!
      .map((channel) => parseInt(channel, 16));
    silhouette.fillStyle =
      channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722 < 100
        ? "#FFFFFF"
        : "#192625";
    silhouette.fillRect(0, 0, width, height);
    silhouette.globalCompositeOperation = "source-over";
    context.globalCompositeOperation = "destination-over";
    for (const [dx, dy] of [
      [-3, 0],
      [3, 0],
      [0, -3],
      [0, 3],
      [-2, -2],
      [2, 2],
      [-2, 2],
      [2, -2],
    ])
      context.drawImage(overlay, dx, dy);
    context.globalCompositeOperation = "source-over";
    thumbnails.set(key, { image: await encode(canvas, true), aspect });
  }
  const drawTray = (
    target: PDFPage,
    rows: ReturnType<typeof guideInventory>,
  ) => {
    const slotWidth = mm(205) / MAX_GUIDE_STEP_TYPES;
    rows.forEach((row, index) => {
      const thumb = thumbnails.get(row.key)!;
      const label = `${row.quantity}x`;
      const labelWidth = bold.widthOfTextAtSize(label, 11);
      const { width, height } = fitGuideThumbnail(
        thumb.aspect,
        slotWidth - mm(5) - labelWidth,
        mm(20),
      );
      const left = FRAME.left + index * slotWidth;
      target.drawImage(thumb.image, {
        x: left,
        y: mm(172) - height / 2,
        width,
        height,
      });
      text(target, label, left + width + mm(1.5), mm(171), 11, bold);
    });
  };
  const drawPartsPages = (
    title: "Parts" | "Extra pieces",
    rows: ReturnType<typeof guideInventory>,
    total: number,
  ) => {
    const cellWidth = FRAME.width / INVENTORY_COLUMNS;
    const cellHeight = mm(26.2);
    for (const inventory of inventoryPages(title, rows)) {
      const target = page();
      text(target, inventory.title, FRAME.left, mm(178), 20, serif);
      right(
        target,
        total.toLocaleString("en-US"),
        PAGE.width - FRAME.left,
        mm(179),
        18,
        serif,
      );
      right(target, "pieces", PAGE.width - FRAME.left, mm(174), 7);
      inventory.rows.forEach((row, index) => {
        const cx = FRAME.left + ((index % INVENTORY_COLUMNS) + 0.5) * cellWidth;
        const top =
          mm(169) - Math.floor(index / INVENTORY_COLUMNS) * cellHeight;
        const thumbnail = thumbnails.get(row.key)!;
        const imageBoxHeight = mm(14);
        const { width, height } = fitGuideThumbnail(
          thumbnail.aspect,
          cellWidth - mm(2),
          imageBoxHeight,
        );
        target.drawImage(thumbnail.image, {
          x: cx - width / 2,
          y: top - (imageBoxHeight + height) / 2,
          width,
          height,
        });
        centered(target, `${row.quantity}x`, cx, top - mm(17.5), 9, bold);
        const partSize = Math.min(
          6.7,
          (cellWidth - mm(1.5)) / bold.widthOfTextAtSize(row.part, 1),
        );
        centered(target, row.part, cx, top - mm(20.5), partSize, bold);
        const entry = catalog.get(row.key)!;
        const words =
            `${entry.color_name?.trim() || "Unknown color"} / ${row.color}`.split(
              " ",
            ),
          lines: string[] = [];
        let current = "";
        for (const word of words) {
          const candidate = current ? `${current} ${word}` : word;
          if (
            regular.widthOfTextAtSize(candidate, 6.1) > cellWidth - mm(1.5) &&
            current
          ) {
            lines.push(current);
            current = word;
          } else current = candidate;
        }
        if (current) lines.push(current);
        const labelSize = Math.min(
          6.1,
          mm(4.8) / lines.length,
          ...lines.map(
            (line) =>
              (cellWidth - mm(1.5)) / regular.widthOfTextAtSize(line, 1),
          ),
        );
        lines.forEach((line, index) =>
          centered(
            target,
            line,
            cx,
            top - mm(20.7) - (index + 1) * labelSize,
            labelSize,
          ),
        );
      });
    }
  };
  return { drawPartsPages, drawTray };
}
