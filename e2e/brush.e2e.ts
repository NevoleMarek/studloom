import { type Page, expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

async function paintedStuds(page: Page) {
  return page.locator("canvas.piece-brush-wash").evaluate((canvas: HTMLCanvasElement) => {
    const { width, height } = canvas;
    const pixels = canvas.getContext("2d")?.getImageData(0, 0, width, height).data;
    if (!pixels) {
      throw new Error("Missing mask canvas pixels");
    }
    const painted = [];
    for (let index = 0; index < width * height; index += 1) {
      if ((pixels[index * 4 + 3] ?? 0) > 0) {
        painted.push([index % width, Math.floor(index / width)]);
      }
    }
    return painted;
  });
}

async function openMask(page: Page) {
  await page.goto("/");
  await page.getByRole("tab", { name: "Image" }).click();
  await page.locator('input[accept*="image"]').setInputFiles("e2e/fixtures/red.png");
  await page.getByRole("tab", { name: "Brush" }).click();
  const controls = page.getByRole("group", { name: "Brush controls" });
  await controls.getByRole("button", { name: "Mask only" }).click();
  await controls.getByRole("button", { name: "Rectangle" }).click();
  const tile = controls.getByRole("button", { name: "Tile", exact: true });
  await tile.click();
  await tile.focus();
}

async function tapScrolledMask(page: Page) {
  const stage = page.locator(".piece-brush-stage");
  const offsets = await stage.evaluate((element) => {
    element.scrollLeft = element.scrollWidth;
    element.scrollTop = element.scrollHeight;
    return [element.scrollLeft, element.scrollTop];
  });
  expect(Math.min(...offsets)).toBeGreaterThan(0);
  const target = await page.getByRole("grid", { name: "Piece type brush" }).evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const cell = bounds.width / 32;
    return { clientX: bounds.right - 2.5 * cell, clientY: bounds.bottom - 2.5 * cell, cell };
  });
  await page.touchscreen.tap(target.clientX, target.clientY);
  expect(await stage.evaluate((element) => [element.scrollLeft, element.scrollTop])).toEqual(
    offsets,
  );
  expect(await paintedStuds(page)).toEqual([[29, 29]]);
  return target;
}

test("a tap and a reversed drag on a scrolled mask paint the touched studs and undo separately", async ({
  page,
}) => {
  await openMask(page);
  const { clientX, clientY, cell } = await tapScrolledMask(page);
  await page.mouse.move(clientX, clientY);
  await page.mouse.down();
  await page.mouse.move(clientX - cell, clientY - cell);
  await page.mouse.up();
  expect(await paintedStuds(page)).toEqual([
    [28, 28],
    [29, 28],
    [28, 29],
    [29, 29],
  ]);
  const undo = page.getByRole("button", { name: "Undo" });
  await undo.click();
  expect(await paintedStuds(page)).toEqual([[29, 29]]);
});
