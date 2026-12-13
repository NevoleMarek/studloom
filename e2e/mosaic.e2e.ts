import { type Locator, type Page, expect, test } from "@playwright/test";
import { PDFDict, PDFDocument, PDFName, PDFRef } from "pdf-lib";

import { coverImage, pageImageColor, pageOperators } from "./pdf-artifact";
import { addGreenExtra, paintTile, saveHistoricalSwatch, uploadPhoto } from "./mosaic-actions";
import { mosaicResponseSchema } from "@lego-art/shared";

async function checkInventory(page: Page) {
  await page.getByRole("tab", { name: "Buying List" }).click();
  const inventory = page.getByRole("table", { name: "Parts list" });
  await expect(inventory.getByRole("row", { name: /3070b/u })).toContainText("1024");
}

async function download(page: Page, button: string, path: string) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: button }).click(),
  ]);
  await file.saveAs(path);
  return file.suggestedFilename();
}

async function openBuildGuide(page: Page) {
  await page.getByRole("tab", { name: "Mosaic" }).click();
  await page.getByRole("button", { name: "Build guide PDF" }).click();
}

async function checkSavedProject(page: Page, path: string) {
  await openBuildGuide(page);
  await page.getByRole("spinbutton", { name: "Column" }).fill("12");
  expect(await download(page, "Save", path)).toBe("red.legoart");
  return saveHistoricalSwatch(path);
}

async function reopenPaintedProject(page: Page, path: string) {
  await page.reload();
  await page.getByRole("radio", { name: "Green" }).check();
  await openOverUnsavedChanges(page, path);
  await expect(page.getByText("Project opened.")).toBeAttached();
  await page.getByRole("tab", { name: "Brush" }).click();
  await expect(page.getByRole("gridcell")).toHaveAccessibleName("Row 1, column 1: Tile");
}

async function openOverUnsavedChanges(page: Page, path: string) {
  const opener = page.getByRole("button", { name: "Open", exact: true });
  const dialog = page.getByRole("alertdialog", { name: "Discard unsaved changes?" });
  async function chooseFile() {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), opener.click()]);
    await chooser.setFiles(path);
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  }
  await chooseFile();
  await dialog.press("Escape");
  await expect(opener).toBeFocused();
  await expect(page.getByRole("radio", { name: "Green" })).toBeChecked();
  await chooseFile();
  await dialog.getByRole("button", { name: "Discard and open" }).click();
}

async function checkXml(page: Page) {
  await page.getByRole("tab", { name: "Buying List" }).click();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Copy XML" }).click();
  await expect(page.getByText("XML copied to clipboard")).toBeAttached();
  const xml = await page.evaluate(async () => navigator.clipboard.readText());
  expect(xml).toContain("<ITEMID>3070</ITEMID>");
  expect(xml).toContain("<MINQTY>1024</MINQTY>");
}

function coverResource(resources: PDFDict, kind: string, alias = "") {
  const ref = resources.lookup(PDFName.of(kind), PDFDict).get(PDFName.of(alias));
  expect(ref).toBeInstanceOf(PDFRef);
  return ref?.toString();
}

function titleDrawing(resources: PDFDict, title: string, imageBottom: number) {
  const fonts = [...title.matchAll(/^\/(?<font>\S+) (?<size>[\d.]+) Tf$/gmu)];
  expect(fonts).toHaveLength(1);
  const fontSize = Number(fonts[0]?.groups?.size);
  const position = /^1 0 0 1 (?<left>[\d.]+) (?<baseline>[\d.]+) Tm$/mu.exec(title)?.groups;
  const baseline = Number(position?.baseline);
  // Archivo Black's uppercase ink rises just over 0.7 em above the baseline.
  expect(baseline + 0.72 * fontSize).toBeLessThan(imageBottom);
  expect(title).toMatch(/ Tj$/mu);
  return {
    font: coverResource(resources, "Font", fonts[0]?.groups?.font),
    fontSize,
    left: Number(position?.left),
    gapToBaseline: Number((imageBottom - baseline).toFixed(4)),
    operators: title.match(/^.* (?:rg|Tj)$/gmu),
  };
}

function coverDrawing(pdf: PDFDocument, index: number) {
  const page = pdf.getPage(index);
  const resources = page.node.lookup(PDFName.of("Resources"), PDFDict);
  const operators = pageOperators(pdf, index);
  const images = [...operators.matchAll(/^\/(?<image>\S+) Do$/gmu)];
  expect(images).toHaveLength(1);
  const [art = "", title = ""] = operators.split(/^\/\S+ Do$/mu);
  const imageState = art.slice(art.lastIndexOf("\nq\n"));
  const imageBottom = Number(/^1 0 0 1 [\d.]+ (?<y>[\d.]+) cm$/mu.exec(imageState)?.groups?.y);
  return {
    pageSize: page.getSize(),
    background: art.match(/^.* (?:rg|m|l)$/gmu),
    image: Bun.hash(coverImage(resources, images[0]?.groups?.image).getContents()),
    // The image scale matrix gives its printed width in PDF points.
    width: Number(
      /^(?<width>\d{2,}(?:\.\d+)?) 0 0 [\d.]+ 0 0 cm$/mu.exec(imageState)?.groups?.width,
    ),
    title: titleDrawing(resources, title, imageBottom),
  };
}

function checkCreamPaper(background: string[] | null) {
  const paper = background?.find((operator) => operator.endsWith(" rg"));
  const [red = 0, green = 0, blue = 0] = (paper ?? "").split(" ").map(Number);
  expect(blue).toBeGreaterThan(0.8);
  expect(green).toBeGreaterThan(blue);
  expect(red).toBeGreaterThan(green);
}

function checkCoverDetail(pdf: PDFDocument) {
  const { image: frontImage, width: frontWidth, ...frontStyle } = coverDrawing(pdf, 0);
  const {
    image: detailImage,
    width: detailWidth,
    ...backStyle
  } = coverDrawing(pdf, pdf.getPageCount() - 1);
  expect(backStyle).toEqual(frontStyle);
  checkCreamPaper(frontStyle.background);
  expect(detailImage).not.toBe(frontImage);
  const subject: unknown = JSON.parse(pdf.getSubject() ?? "{}");
  const widthInStuds = detailWidth / ((frontWidth / 32) * 4);
  expect(subject).toMatchObject({
    coverDetail: {
      scaleVsFront: 4,
      projection: "guide",
      degrees: 22.5,
      projectedStudBounds: {
        minX: expect.closeTo(11.5 - widthInStuds / 2),
        maxX: expect.closeTo(11.5 + widthInStuds / 2),
      },
    },
  });
  expect(subject).toHaveProperty("coverDetail.focalStud.x", 11);
  expect(subject).toHaveProperty("coverDetail.focalStud.y", 0);
}

async function checkPdf(page: Page, path: string) {
  await openBuildGuide(page);
  await expect(page.getByRole("spinbutton", { name: "Column" })).toHaveValue("12");
  await page.getByRole("textbox", { name: "Manual title (optional)" }).fill("Kia ora kiwis");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("textbox", { name: "Manual title (optional)" }).press("Enter"),
  ]);
  await file.saveAs(path);
  const pdf = await PDFDocument.load(await Bun.file(path).arrayBuffer());
  expect(pdf.getTitle()).toBe("Kia ora kiwis");
  checkCoverDetail(pdf);
  checkGuidePages(pdf);
}

function checkGuidePages(pdf: PDFDocument) {
  // Page 1 shows the saved blue mosaic. Its inventory comes immediately before the green extra.
  for (const index of [0, 1]) {
    const [red, green, blue] = pageImageColor(pdf, index);
    // The exported face includes lighting, so allow a small difference from #1818E0.
    expect(
      Math.max(Math.abs(red - 24), Math.abs(green - 24), Math.abs(blue - 224)),
      `Saved swatch on guide page ${index + 1}`,
    ).toBeLessThan(20);
  }
  const [red, green, blueChannel] = pageImageColor(pdf, 2);
  expect(green).toBeGreaterThan(2 * Math.max(red, blueChannel));
  const labels = pageOperators(pdf, 3).match(/^.*\sT[Jj]$/gmu) ?? [];
  expect(labels, "Only the tray quantity, step number and footer appear on the step").toHaveLength(
    3,
  );
}

test("a painted photo reopens with its brush marks, buying list and downloadable build instructions", async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  await preparePaintedBuild(page);
  const path = testInfo.outputPath("red.legoart");
  const currentRed = await checkSavedProject(page, path);
  await reopenPaintedProject(page, path);
  await checkXml(page);
  await checkPdf(page, testInfo.outputPath("build-guide.pdf"));
  await checkRegeneratedColor(page, currentRed);
});

async function preparePaintedBuild(page: Page) {
  await uploadPhoto(page);
  await checkInventory(page);
  await checkBuildSummary(page);
  await paintTile(page);
  await checkInventory(page);
  await addGreenExtra(page);
}

async function checkRegeneratedColor(page: Page, currentRed: string) {
  const regenerated = page.waitForResponse("**/v1/mosaics?*");
  await page.getByRole("combobox", { name: "Fill strategy" }).selectOption("fewer_pieces");
  const response = await regenerated;
  const current = mosaicResponseSchema.parse(await response.json());
  expect(current.catalog_entries.find((entry) => entry.color_id === 4)?.rgb).toBe(currentRed);
}

async function textInsets(control: Locator) {
  return control.evaluate((button) => {
    const text = document.createRange();
    text.selectNodeContents(button);
    const label = text.getBoundingClientRect();
    const bounds = button.getBoundingClientRect();
    return { left: label.left - bounds.left, right: bounds.right - label.right };
  });
}

test("on a narrow screen the tabs respond beside their labels and the project actions share a row", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await checkTabTargets(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await checkNarrowSettings(page);
  await paintNarrowBoard(page);
});

async function checkNarrowSettings(page: Page) {
  const settings = page.getByRole("button", { name: "Settings", exact: true });
  await settings.press("Enter");
  const drawer = page.getByRole("dialog", { name: "Settings" });
  await checkProjectRow(drawer);
  await drawer.press("Escape");
  await expect(settings).toBeFocused();
}

async function paintNarrowBoard(page: Page) {
  await page.getByRole("tab", { name: "Image" }).click();
  await page.locator('input[accept*="image"]').setInputFiles("e2e/fixtures/red.png");
  await page.getByRole("tab", { name: "Brush" }).click();
  await page.getByRole("button", { name: "Tile", exact: true }).click();
  const board = page.getByRole("grid", { name: "Piece type brush" });
  await board.click();
  await expect(page.getByRole("gridcell")).toHaveAccessibleName(/: Tile$/u);
}

async function checkBuildSummary(page: Page) {
  await page.getByRole("tab", { name: "Mosaic" }).click();
  await expect(page.getByText(/^1,?024 pieces$/u)).toBeVisible();
  await Promise.all(
    ["Collections", "Build guide PDF"].map(async (name) => {
      const { left, right } = await textInsets(page.getByRole("button", { name, exact: true }));
      expect(Math.abs(left - right), name).toBeLessThan(2);
    }),
  );
}

async function checkProjectRow(drawer: Locator) {
  const open = drawer.getByRole("button", { name: "Open", exact: true });
  const save = drawer.getByRole("button", { name: "Save", exact: true });
  await expect(open).toBeVisible();
  await expect(save).toBeVisible();
  const openBounds = await open.boundingBox();
  const saveBounds = await save.boundingBox();
  if (!openBounds || !saveBounds) {
    throw new Error("Project actions are outside the drawer");
  }
  expect(openBounds.y).toBe(saveBounds.y);
  expect(openBounds.x + openBounds.width).toBeLessThanOrEqual(saveBounds.x);
}

async function checkTabTargets(page: Page) {
  const tabs = page.getByRole("tablist", { name: "Workspace views" });
  await checkTabPadding(tabs);
  const brush = tabs.getByRole("tab", { name: "Brush" });
  const bounds = await brush.boundingBox();
  if (!bounds) {
    throw new Error("Brush tab is outside the viewport");
  }
  await page.mouse.click(bounds.x + 3, bounds.y + bounds.height / 2);
  await expect(brush).toHaveAttribute("aria-selected", "true");
  await brush.press("ArrowLeft");
  await expect(tabs.getByRole("tab", { name: "Image" })).toBeFocused();
}

async function checkTabPadding(tabs: Locator) {
  await expect(tabs.getByRole("tab")).toHaveCount(4);
  const controls = await tabs.getByRole("tab").all();
  await Promise.all(
    controls.map(async (tab) => {
      const { left, right } = await textInsets(tab);
      expect(Math.min(left, right), (await tab.textContent()) ?? undefined).toBeGreaterThan(4);
    }),
  );
}

async function interceptMissingPrint(page: Page) {
  await page.route("**/missing-print.png", async (route) => route.abort());
  await page.route("**/v1/mosaics?*", async (route) => {
    const response = await route.fetch();
    const mosaic = mosaicResponseSchema.parse(await response.json());
    const [tile] = mosaic.catalog_entries;
    if (!tile) {
      throw new Error("Missing generated tile");
    }
    tile.artwork = {
      image_url: "/missing-print.png",
      width: 1,
      height: 1,
      sample_width: 4,
      sample_height: 4,
      samples: [
        "ff0000",
        "ff0000",
        "00ff00",
        "00ff00",
        "ff0000",
        "ff0000",
        "00ff00",
        "00ff00",
        "0000ff",
        "0000ff",
        "ffff00",
        "ffff00",
        "0000ff",
        "0000ff",
        "ffff00",
        "ffff00",
      ],
      sources: [],
      license: "CC BY 4.0",
      orientation: "ldraw-x-right-z-up",
    };
    for (const piece of mosaic.placements) {
      piece.rotation = ([0, 90, 180, 270] as const)[piece.x % 4] ?? 0;
    }
    await route.fulfill({ json: mosaic });
  });
}

test("a dense mosaic keeps the saved pattern at every rotation when the print image is missing", async ({
  page,
}) => {
  await interceptMissingPrint(page);
  await uploadPhoto(page);
  await page.getByRole("tab", { name: "Mosaic" }).click();
  const canvas = page.getByRole("group", { name: "32 by 32 stud mosaic" }).locator("canvas");
  await expect
    .poll(async () =>
      canvas.evaluate((node: HTMLCanvasElement) => {
        const context = node.getContext("2d");
        return [0, 1, 2, 3].map((column) => {
          const pixelX = Math.floor(((column + 0.25) * node.width) / 32);
          const pixelY = Math.floor((0.25 * node.height) / 32);
          return context?.getImageData(pixelX, pixelY, 1, 1).data.join(",");
        });
      }),
    )
    .toEqual(["255,0,0,255", "0,0,255,255", "255,255,0,255", "0,255,0,255"]);
});

test("trying an example generates a mosaic with a buying list and BrickLink export", async ({
  page,
}) => {
  await page.goto("/");
  await setInvalidCopyLimit(page);
  await page.getByRole("button", { name: "Try example" }).click();
  await expect(
    page.getByRole("tabpanel", { name: "Mosaic" }).getByRole("group", { name: /stud mosaic/u }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy XML" })).toBeHidden();
  await page.getByRole("tab", { name: "Buying List" }).click();
  await expect(page.getByRole("table", { name: "Parts list" })).toContainText("3070b");
  await expect(page.getByRole("button", { name: "Copy XML" })).toBeEnabled();
});

test("dropping a wide photo keeps its centered crop when starting with 1×1 tiles", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 600 });
  await page.goto("/");
  const drop = page.getByText("Drop a JPEG, PNG or WebP here to build your mosaic.");
  await drop.evaluate(async (target) => {
    const response = await fetch("/examples/alpine-crossing.png");
    const png = await response.blob();
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([png], "wide.png", { type: "image/png" }));
    target.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
  });
  await page.getByRole("button", { name: "Use 1×1 tiles" }).click();
  await compareOriginalCrop(page.getByRole("tabpanel", { name: "Mosaic" }));
});

async function compareOriginalCrop(panel: Locator) {
  const board = panel.getByRole("group", { name: /stud mosaic/u }).locator(".mosaic-board");
  await expect(board).toBeVisible();
  const top = await board.boundingBox();
  await panel.getByRole("button", { name: "Original crop" }).click();
  const crop = panel.getByRole("img", { name: "Original photo fitted to the mosaic crop" });
  const dimensions = await crop.evaluate((image) => {
    const source = image.getBoundingClientRect();
    const frame = image.parentElement?.getBoundingClientRect();
    if (!frame) {
      throw new Error("Missing crop frame");
    }
    return {
      width: frame.width,
      ratio: source.width / frame.width,
      left: (source.x - frame.x) / frame.width,
    };
  });
  expect(dimensions.width).toBe(top?.width);
  expect(dimensions.ratio).toBeCloseTo(2);
  expect(dimensions.left).toBeCloseTo(-0.5);
}

test("an example uses the available tiles when the offline catalog lacks its print", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Record room and piano keys" }).click();
  const mosaic = page.getByRole("tabpanel", { name: "Mosaic" });
  await expect(mosaic.getByRole("group", { name: /stud mosaic/u })).toBeVisible();
  await expect(
    page.getByRole("status").filter({ hasText: "Missing from this catalog" }),
  ).toContainText("2431pr0142");
  await page.getByRole("tab", { name: "Buying List" }).click();
  await expect(page.getByRole("table", { name: "Parts list" })).toContainText("3070b");
});

async function setInvalidCopyLimit(page: Page) {
  await page.getByRole("tab", { name: "Mosaic" }).click();
  await expect(page.getByRole("button", { name: "Build guide PDF" })).toBeDisabled();
  await page.getByLabel("Limit repeated pieces").check();
  await page.getByLabel("Maximum copies per part and color").fill("0");
  await page.getByRole("tab", { name: "Image" }).click();
  await page.getByRole("button", { name: "Edit copy limit" }).click();
  await expect(page.getByLabel("Maximum copies per part and color")).toBeFocused();
  await page.getByRole("tab", { name: "Image" }).click();
}

test("starting a gallery example dismisses an earlier preset error", async ({ page }) => {
  await page.route("**/v1/catalog/parts?q=3069b&**", async (route) => {
    await route.abort();
  });
  await page.goto("/");
  const opener = page.getByRole("button", { name: "Collections", exact: true });
  await opener.click();
  await failMixedPreset(page);
  await page.getByRole("button", { name: "Try example" }).click();
  await expect(page.getByRole("group", { name: /stud mosaic/u })).toBeVisible();
  await opener.click();
  await expect(
    page.getByRole("region", { name: "Starter presets" }).getByRole("alert"),
  ).toHaveCount(0);
});

test("on mobile a preset applies in Collections and returns focus to its opener", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  await expect(settings.getByRole("region", { name: "Starter presets" })).toHaveCount(0);
  const opener = settings.getByRole("button", { name: "Collections", exact: true });
  await opener.click();
  await applyMobilePreset(page.getByRole("dialog", { name: "Collections" }));
  await expect(opener).toBeFocused();
  await expect(settings.getByText("21 parts and colors selected")).toBeVisible();
});

async function applyMobilePreset(dialog: Locator) {
  const presets = dialog
    .getByRole("tabpanel", { name: "Browse" })
    .getByRole("region", { name: "Starter presets" });
  const oneByOne = presets.getByRole("button", { name: "1×1 tiles" });
  await oneByOne.click();
  await expect(presets.getByRole("status")).toHaveText("Selected 21 part and color combinations.");
  await expect(oneByOne).toBeFocused();
  await dialog.getByRole("tab", { name: "Selected" }).click();
  await expect(presets).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close Collections" }).click();
}

async function failMixedPreset(page: Page) {
  const presets = page.getByRole("region", { name: "Starter presets" });
  await presets.getByRole("button", { name: "Mixed tiles" }).click();
  await expect(presets.getByRole("alert")).toBeVisible();
  await page.getByRole("button", { name: "Close Collections" }).click();
}
