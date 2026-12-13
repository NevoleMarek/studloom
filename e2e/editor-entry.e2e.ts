import { type Page, expect, test } from "@playwright/test";

async function openEmptyCollection(page: Page) {
  await page.goto("/");
  await expect(page).toHaveTitle("Studloom");
  await expect(page.getByRole("heading", { name: "Studloom", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Collections", exact: true }).click();
}

for (const hasTouch of [false, true]) {
  test.describe(`a narrow ${hasTouch ? "touch" : "pointer"} viewport`, () => {
    test.use({ viewport: { width: 360, height: 740 }, hasTouch });

    test("opens Collections at the starter presets and offers browsing from an empty selection", async ({
      page,
    }) => {
      await openEmptyCollection(page);
      const dialog = page.getByRole("dialog", { name: "Collections" });
      await expect(dialog.getByRole("heading", { name: "Collections" })).toBeFocused();
      await expect(dialog.getByRole("button", { name: "1×1 tiles", exact: true })).toBeInViewport();
      await expect(dialog.getByRole("alert")).toHaveCount(0);
      await dialog.getByRole("tab", { name: "Selected" }).click();
      await expect(dialog.getByRole("searchbox")).toHaveCount(0);
      await expect(dialog.getByRole("button", { name: "Clear matching" })).toHaveCount(0);
      await dialog.getByRole("button", { name: "Browse pieces" }).click();
      await expect(dialog.getByRole("tab", { name: "Browse", selected: true })).toBeFocused();
    });
  });
}

test("the photo drop area opens the native image chooser across its surface", async ({ page }) => {
  await page.goto("/");
  const area = page.getByRole("region", { name: "Start with a photo" });
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), area.click()]);
  await chooser.setFiles("e2e/fixtures/red.png");
  await expect(page.getByLabel("Replace image", { exact: true })).toBeAttached();
});

for (const tab of ["Brush", "Mosaic", "Buying List"]) {
  test(`choosing an image from the empty ${tab} tab opens the picker in one click`, async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: tab, exact: true }).click();
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.getByRole("button", { name: "Choose image" }).click(),
    ]);
    await chooser.setFiles([]);
    await expect(page.getByRole("tab", { name: "Image", selected: true })).toBeVisible();
    await expect(page.getByLabel("Choose image", { exact: true })).toBeFocused();
  });
}

async function checkOrientedMosaic(page: Page) {
  const board = page.getByRole("group", { name: "32 by 32 stud mosaic" });
  const piece = board.getByRole("button");
  await expect(piece).toHaveAccessibleName(/column 1, row 1, .*Blue$/u);
  await piece.press("End");
  await expect(piece).toHaveAccessibleName(/column 32, row 32, .*Red$/u);
}

test("an EXIF-rotated portrait centers the crop in the displayed orientation", async ({ page }) => {
  await page.goto("/");
  // The 80×40 JPEG rotates clockwise: the white end bands sit above and below its blue-left/red-right center.
  await page.locator('input[accept*="image"]').setInputFiles("e2e/fixtures/oriented-portrait.jpg");
  const source = page.getByRole("img", { name: "Source image" });
  expect(await source.evaluate((image) => image.clientHeight / image.clientWidth)).toBeCloseTo(2);
  const generated = page.waitForRequest(
    (request) => new URL(request.url()).pathname === "/v1/mosaics",
  );
  await page.getByRole("button", { name: "Use 1×1 tiles" }).click();
  const request = await generated;
  const query = new URL(request.url()).searchParams;
  expect(["crop_x", "crop_y", "crop_width", "crop_height"].map((key) => query.get(key))).toEqual([
    "0",
    "0.25",
    "1",
    "0.5",
  ]);
  await checkOrientedMosaic(page);
});
