import { type Page, expect, test } from "@playwright/test";
import {
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  type PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";
import { coverImage, pageOperators } from "./pdf-artifact";

function frontTileIsRed(image: PDFRawStream) {
  const width = image.dict.lookup(PDFName.of("Width"), PDFNumber).asNumber();
  const height = image.dict.lookup(PDFName.of("Height"), PDFNumber).asNumber();
  const rgb = decodePDFRawStream(image).decode();
  return (column: number, row: number) => {
    const pixelX = Math.floor(((column + 0.5) / 32) * width);
    const pixelY = Math.floor(((row + 0.5) / 32) * height);
    const offset = (pixelY * width + pixelX) * 3;
    return (
      Number(rgb[offset]) > 2 * Number(rgb[offset + 1]) &&
      Number(rgb[offset]) > 2 * Number(rgb[offset + 2])
    );
  };
}

async function downloadCornerGuide(page: Page, path: string) {
  await page.goto("/");
  await page.locator('input[accept*="image"]').setInputFiles("e2e/fixtures/red-corners.png");
  await page.getByRole("button", { name: "Use 1×1 tiles" }).click();
  await page.getByRole("button", { name: "Build guide PDF" }).click();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download PDF" }).click(),
  ]);
  await file.saveAs(path);
  return PDFDocument.load(await Bun.file(path).arrayBuffer());
}

test("the front cover shows all four corner tiles of the finished mosaic", async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  const pdf = await downloadCornerGuide(page, testInfo.outputPath("corners.pdf"));
  const resources = pdf.getPage(0).node.lookup(PDFName.of("Resources"), PDFDict);
  const alias = /^\/(?<image>\S+) Do$/mu.exec(pageOperators(pdf, 0))?.groups?.image;
  const isRed = frontTileIsRed(coverImage(resources, alias));
  expect([isRed(0, 0), isRed(31, 0), isRed(0, 31), isRed(31, 31), isRed(16, 16)]).toEqual([
    true,
    true,
    true,
    true,
    false,
  ]);
});
