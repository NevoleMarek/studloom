import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import fontkit from "@pdf-lib/fontkit";
import {
  PDFArray,
  PDFDocument,
  PDFRawStream,
  decodePDFRawStream,
  type PDFPage,
} from "pdf-lib";
import { afterEach, expect, it, vi } from "vitest";
import { ANCHOR_INK, drawGuideEdges } from "./build-guide-anchor";
import { prepareCoverTitle } from "./build-guide-cover";
import { createGuideLocators } from "./build-guide-pdf-locator";
import { createGuidePage } from "./build-guide-pdf-page";

afterEach(() => vi.unstubAllGlobals());

async function printTitle(input?: string) {
  vi.stubGlobal(
    "fetch",
    async (url: string) =>
      new Response(new Uint8Array(await readFile("public" + url))),
  );
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const layout = await prepareCoverTitle(pdf, input);
  const page = pdf.addPage([(270 * 72) / 25.4, (192 * 72) / 25.4]);
  const drawn = vi.spyOn(page, "drawText");
  layout?.draw(page, (7.65 * 72) / 25.4);
  return { page, layout, runs: drawn.mock.calls };
}
function printedText(page: PDFPage) {
  const contents = page.node.Contents();
  if (!contents) return [];
  const streams =
    contents instanceof PDFArray ? contents.asArray() : [contents];
  return streams.flatMap((ref) => {
    const stream = page.doc.context.lookup(ref);
    if (!(stream instanceof PDFRawStream))
      throw new Error("Missing PDF content stream");
    const operators = new TextDecoder().decode(
      decodePDFRawStream(stream).decode(),
    );
    return Array.from(
      operators.matchAll(/(<[0-9A-F]+>) Tj/g),
      ([, hex]) => hex,
    );
  });
}

it.each([
  { title: "Kia ora kiwis", expected: "KIA ORA KIWIS" },
  { title: "LEGO iPhone český", expected: "LEGO IPHONE ČESKÝ" },
  { title: undefined, expected: "" },
  { title: "  ", expected: "" },
])(
  "prints the uppercase name and retains the entered metadata ($title)",
  async ({ title, expected }) => {
    const { page, runs } = await printTitle(title);
    expect(runs.map(([value]) => value).join("")).toBe(expected);
    if (expected) expect(runs[0][1]?.font?.name).toBe("ArchivoBlack-Regular");
    expect((await PDFDocument.load(await page.doc.save())).getTitle()).toBe(
      title?.trim() || "Mosaic build guide",
    );
  },
);

it("prints Cyrillic, Hebrew, and rare currency symbols with available glyphs", async () => {
  const { runs } = await printTitle("Москва ₪ ₹ ₽");
  expect(runs.map(([text]) => text).join("")).toBe("МОСКВА ₪ ₹ ₽");
  for (const [text, options] of runs) {
    for (const ch of text)
      expect(options?.font?.getCharacterSet()).toContain(ch.codePointAt(0));
  }
});

it.each([
  [`שלום ${"W".repeat(14)} ABC שלום`, `${"W".repeat(14)} םולשםולש ABC`],
  [`שלום ${"W".repeat(14)}\nABC שלום`, `${"W".repeat(14)} םולשABC םולש`],
  ["שלום!", "!םולש"],
  ["שלום, עולם", "םלוע ,םולש"],
  ["A שלום עולם B", "A םלוע םולש B"],
  ["שלום (ABC) עולם", "םלוע (ABC) םולש"],
])("paints the glyphs of %s in visual order", async (title, expected) => {
  const { page, runs } = await printTitle(title);
  const [printed] = (await PDFDocument.load(await page.doc.save())).getPages();
  const operators = printedText(printed);
  const visible = await Promise.all(
    operators.map(async (hex, i) => {
      const name = runs[i][1]!.font!.name.replace(
        /^LiberationSerif$/,
        "LiberationSerif-Regular",
      );
      const face = fontkit.create(
        new Uint8Array(await readFile(`public/fonts/${name}.ttf`)),
      );
      // Decode the glyph IDs actually painted by the saved PDF, left to right.
      const chars = new Map(
        Array.from(expected, (ch) => [
          face.glyphForCodePoint(ch.codePointAt(0)!).id,
          ch,
        ]),
      );
      return hex
        .slice(1, -1)
        .match(/.{4}/g)!
        .map((id) => chars.get(parseInt(id, 16)) ?? "�")
        .join("");
    }),
  );
  expect(visible.join("")).toBe(expected);
});

it("preserves the line before an indivisible over-wide grapheme and marks the omitted text", async () => {
  const title = `Before ${"ᄀ".repeat(120)} After`;
  const { page, runs } = await printTitle(title);
  const [printed] = (await PDFDocument.load(await page.doc.save())).getPages();
  const font = runs[0][1]!.font!;
  expect(printedText(printed)).toEqual(
    ["BEFORE", "…"].map((line) => font.encodeText(line).toString()),
  );
  expect(printed.doc.getTitle()).toBe(title);
});

it.each([
  {
    title: "VzpomínkaNaPředjarníProcházkuČeskýmKrumlovem".repeat(2),
    complete: true,
  },
  {
    title: "Návrat do Českého Krumlova ".repeat(160).slice(0, 4096),
    complete: false,
  },
])(
  "fits long names within the cover and marks truncation only when necessary ($complete)",
  async ({ title, complete }) => {
    const { page, runs, layout } = await printTitle(title);
    const printed = runs.map(([text]) => text).join("");
    if (complete) expect(printed).toBe(title.toUpperCase());
    else expect(printed).toMatch(/…$/u);
    expect(runs.length).toBeGreaterThan(1);
    expect(layout!.height).toBeLessThanOrEqual((30 * 72) / 25.4);
    for (const [text, options] of runs) {
      expect(options!.size).toBeGreaterThanOrEqual(21);
      const width = options!.font!.widthOfTextAtSize(text, options!.size!);
      expect(width).toBeLessThan((252 * 72) / 25.4);
      const left = options!.x!;
      const right = page.getWidth() - left - width;
      // The title centers its ink, so the advance box can differ by a glyph's side bearing.
      expect(Math.abs(left - right)).toBeLessThan(options!.size! / 5);
    }
  },
);

it("locates an enlarged step within the whole mosaic without printing labels", async () => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont("Helvetica");
  const layout = createGuidePage(pdf, font, font, font, () => {});
  const page = pdf.addPage();
  const rectangles = vi.spyOn(page, "drawRectangle");
  const { drawStepLocator } = createGuideLocators(
    layout,
    { x: 0, y: 0, width: 96, height: 64 },
    32,
  );
  drawStepLocator(
    page,
    { x: 32, y: 0, width: 64, height: 32 },
    { x: 48, y: 8, width: 24, height: 16 },
    [],
  );
  const boxes = rectangles.mock.calls.map(([box]) => box!);
  const whole = boxes.reduce((largest, box) =>
    box.width! > largest.width! ? box : largest,
  );
  const relativeBoxes = boxes.map((box) => [
    (box.x! - whole.x!) / whole.width!,
    (box.y! - whole.y!) / whole.height!,
    box.width! / whole.width!,
    box.height! / whole.height!,
  ]);
  expect(relativeBoxes).toContainEqual([
    expect.closeTo(1 / 3),
    expect.closeTo(0.5),
    expect.closeTo(2 / 3),
    expect.closeTo(0.5),
  ]);
  expect(relativeBoxes).toContainEqual([
    expect.closeTo(0.5),
    expect.closeTo(5 / 8),
    expect.closeTo(0.25),
    expect.closeTo(0.25),
  ]);
  const [printed] = (await PDFDocument.load(await pdf.save())).getPages();
  expect(printedText(printed)).toEqual([]);
});

it("marks every stud on real edges, highlights the starter across a seam and leaves cropped sides unmarked", async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage();
  const lines = vi.spyOn(page, "drawLine");
  const view = { x: 0, y: 48, width: 52, height: 16 };
  const starter = { x: 46, y: 50, width: 5, height: 2 };
  drawGuideEdges(page, view, 48, (x, y) => ({ x, y: 100 - y }), starter);

  const strokes = lines.mock.calls.map(([line]) => line);
  const top = strokes.filter(({ start, end }) => start.y === 52 && end.y > 52);
  const left = strokes.filter(({ start, end }) => start.x === 0 && end.x < 0);
  expect(top.map(({ start }) => start.x).sort((a, b) => a - b)).toEqual(
    Array.from({ length: 52 }, (_, i) => i + 0.5),
  );
  expect(left.map(({ start }) => start.y).sort((a, b) => b - a)).toEqual(
    Array.from({ length: 16 }, (_, i) => 51.5 - i),
  );
  const ticks = strokes.filter(({ color }) =>
    isDeepStrictEqual(color, ANCHOR_INK),
  );
  expect(new Set(ticks.map(({ start }) => start))).toEqual(
    new Set([
      { x: 46.5, y: 52 },
      { x: 47.5, y: 52 },
      { x: 48.5, y: 52 },
      { x: 49.5, y: 52 },
      { x: 50.5, y: 52 },
      { x: 0, y: 49.5 },
      { x: 0, y: 48.5 },
    ]),
  );
  expect(strokes.some(({ start }) => start.x === 52 || start.y === 36)).toBe(
    false,
  );
  const [printed] = (await PDFDocument.load(await pdf.save())).getPages();
  expect(printedText(printed)).toEqual([]);
});
