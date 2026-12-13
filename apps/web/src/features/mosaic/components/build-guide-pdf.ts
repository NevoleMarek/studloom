import { physicalBaseplateSize } from "../lib/baseplate-size";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, type PDFPage } from "pdf-lib";
import type { CroppedPhoto } from "../lib/image-crop";
import type {
  ExtraPiece,
  MosaicPlacement,
  MosaicResponse,
} from "../lib/mosaic-types";
import { placementCameras } from "./build-guide-camera";
import { loadGuideArtwork, requiredBytes } from "./build-guide-artwork";
import { GUIDE_SIN, buildIsometricScene } from "./isometric-geometry";
import {
  guideDisplayOrder,
  guideInventory,
  planBuildGuideBook,
} from "./build-guide-plan";
import { FRAME, PAGE, mm, createGuidePage } from "./build-guide-pdf-page";
import { drawPhotoPage, drawArtworkCredits } from "./build-guide-pdf-endmatter";
import { createGuideRaster } from "./build-guide-pdf-raster";
import { createGuideCovers } from "./build-guide-pdf-covers";
import { createBoardRenderer } from "./build-guide-pdf-board";
import { createBoardMarks } from "./build-guide-pdf-board-marks";
import { createGuideLocators } from "./build-guide-pdf-locator";
import { createPartsPages } from "./build-guide-pdf-parts";

// Yield to pending user input without paying nested timers' minimum delay.
const pause = () =>
  (
    globalThis as { scheduler?: { yield?: () => Promise<void> } }
  ).scheduler?.yield?.() ??
  new Promise<void>((resolve) => setTimeout(resolve, 0));
type Options = {
  artworkTitle?: string;
  photo?: CroppedPhoto;
  extras?: ExtraPiece[];
  signal?: AbortSignal;
  onArtworkProgress?: (loaded: number, total: number) => void;
  onProgress?: (current: number, total: number) => void;
};
/** Render a frozen mosaic with whole-piece window ownership and bounded raster resources. */
export async function createBuildGuidePdf(
  mosaic: MosaicResponse,
  start: { x: number; y: number },
  options: Options = {},
) {
  const check = () => options.signal?.throwIfAborted();
  let deadline = performance.now() + 10;
  const yieldIfNeeded = async () => {
    if (performance.now() < deadline) return;
    await pause();
    check();
    deadline = performance.now() + 10;
  };
  check();
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const [regular, bold, serif] = await Promise.all(
    [
      "LiberationSans-Regular",
      "LiberationSans-Bold",
      "LiberationSerif-Regular",
    ].map(async (name) => {
      const bytes = await requiredBytes(
        `/fonts/${name}.ttf`,
        "guide font",
        options.signal,
      );
      check();
      return pdf.embedFont(bytes, { subset: true });
    }),
  );
  const catalog = new Map(
    mosaic.catalog_entries.map((entry) => [
      `${entry.part_id}:${entry.color_id}`,
      entry,
    ]),
  );
  const representatives = new Map<string, MosaicPlacement>();
  for (let i = 0; i < mosaic.placements.length; i++) {
    const piece = mosaic.placements[i],
      key = `${piece.p}:${piece.c}`;
    if (!representatives.has(key)) representatives.set(key, piece);
    if (i % 512 === 0) {
      check();
      await yieldIfNeeded();
    }
  }
  const extraRows = (options.extras ?? []).map(({ entry, quantity }) => {
    const { part_id: part, color_id: color } = entry;
    const key = `${part}:${color}`;
    if (!representatives.has(key)) {
      const { dimensions_studs, height_ldu, top_connection } = entry;
      if (!dimensions_studs || height_ldu == null || !top_connection)
        throw new Error(`Missing rendering geometry for ${part} / ${color}.`);
      catalog.set(key, entry);
      representatives.set(key, {
        id: key,
        p: part,
        c: color,
        x: 0,
        y: 0,
        z: 0,
        rotation: 0,
        width: dimensions_studs[0],
        height: dimensions_studs[1],
        height_ldu,
        top_connection,
      });
    }
    return { key, part, color, quantity };
  });
  const textures = await loadGuideArtwork(
    representatives,
    catalog,
    options.signal,
    options.onArtworkProgress,
  );
  const rendering = createGuideRaster(pdf, textures, check, yieldIfNeeded);
  const layout = createGuidePage(pdf, regular, bold, serif, check);
  const { page, text, right } = layout;
  const { drawPartsPages, drawTray } = await createPartsPages(
    layout,
    rendering,
    catalog,
    representatives,
    mosaic,
  );
  const displayOrder = guideDisplayOrder(
    representatives.values(),
    catalog.values(),
  );
  const book = await planBuildGuideBook(mosaic, start, {
    signal: options.signal,
    yieldControl: yieldIfNeeded,
  });
  check();
  const maxRise = mosaic.placements.reduce(
    (max, piece) =>
      Math.max(
        max,
        ((piece.z +
          piece.height_ldu +
          (piece.top_connection === "stud" ? 4 : 0)) /
          20) *
          GUIDE_SIN,
      ),
    0,
  );
  const size = physicalBaseplateSize(mosaic) ?? 32;
  const whole = {
    x: 0,
    y: 0,
    width: Math.ceil(mosaic.width / size) * size,
    height: Math.ceil(mosaic.height / size) * size,
  };
  // Build the finished geometry once. The covers use the real colored base without construction seams.
  const artwork = buildIsometricScene(
    { ...mosaic, baseplate_size: null },
    catalog,
    { projection: "guide" },
  );
  const drawMarks = createBoardMarks(layout, rendering, size, catalog);
  const board = createBoardRenderer(
    rendering,
    artwork,
    mosaic.placements,
    maxRise,
    drawMarks,
  );
  const drawBackCover = await createGuideCovers(
    pdf,
    layout,
    rendering,
    artwork,
    options.artworkTitle,
    options.signal,
  );
  drawPartsPages(
    "Parts",
    guideInventory(mosaic.placements, displayOrder),
    mosaic.placements.length,
  );
  drawPartsPages(
    "Extra pieces",
    extraRows.sort(
      (a, b) => displayOrder.get(a.key)! - displayOrder.get(b.key)!,
    ),
    extraRows.reduce((total, row) => total + row.quantity, 0),
  );
  const { locator, drawStepLocator } = createGuideLocators(layout, whole, size);
  const stepPages = new Set<PDFPage>();
  const completed = new Set<string>();
  let previousWindowId: string | undefined;
  const windowById = new Map(book.windows.map((window) => [window.id, window]));
  const cameras = placementCameras(book.steps, windowById, FRAME, maxRise);
  for (let index = 0; index < book.steps.length; index++) {
    check();
    const step = book.steps[index],
      window = windowById.get(step.windowId)!;
    const opensWindow = previousWindowId !== window.id;
    if (book.windows.length > 1 && opensWindow) {
      const opener = page();
      text(opener, "Preview", FRAME.left, mm(183), 12, bold);
      locator(opener, window);
      const preview = new Map(
        window.context
          .filter((piece) => completed.has(piece.id))
          .map((piece) => [piece.id, piece]),
      );
      for (const piece of window.pieces) preview.set(piece.id, piece);
      await board.draw(
        opener,
        [...preview.values()],
        window.region,
        window.region,
      );
    }
    previousWindowId = window.id;
    const target = page();
    stepPages.add(target);
    drawTray(target, guideInventory(step.pieces, displayOrder));
    right(
      target,
      String(index + 1),
      PAGE.width - FRAME.left,
      mm(166),
      Math.min(48, mm(43) / serif.widthOfTextAtSize(String(index + 1), 1)),
      serif,
    );
    const region = cameras[index];
    const anchor = opensWindow ? step.pieces[0] : undefined;
    const context = board.continuesRegion(region)
      ? step.pieces
      : [
          ...window.context.filter((piece) => completed.has(piece.id)),
          ...step.pieces,
        ];
    await board.draw(
      target,
      context,
      region,
      window.region,
      step.pieces,
      anchor,
    );
    if (region !== window.region || book.windows.length > 1)
      drawStepLocator(target, window.region, region, step.pieces);
    text(
      target,
      `${index + 1} / ${book.steps.length}`,
      FRAME.left,
      mm(12.5),
      8.18,
      regular,
      true,
    );
    for (const piece of step.pieces) completed.add(piece.id);
    options.onProgress?.(index + 1, book.steps.length);
    await yieldIfNeeded();
  }
  if (completed.size !== mosaic.placements.length)
    throw new Error("The build guide does not cover every physical placement.");
  if (options.photo)
    await drawPhotoPage(layout, rendering, mosaic, options.photo);
  drawArtworkCredits(layout, catalog, representatives);
  for (const [index, target] of pdf.getPages().entries())
    if (index > 0 && !stepPages.has(target))
      right(
        target,
        `${index + 1} / ${pdf.getPageCount()}`,
        PAGE.width - FRAME.left,
        mm(7),
        8.18,
      );
  check();
  await drawBackCover(start, mosaic.id, mosaic.render_revision);
  check();
  const bytes = await pdf.save();
  check();
  return bytes;
}
