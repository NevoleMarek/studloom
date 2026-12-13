import { tileCatalogEntrySchema } from "@lego-art/shared";
import { type Page, expect } from "@playwright/test";

export async function uploadPhoto(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Collections" }).click();
  await page
    .getByRole("treeitem", { name: "Tiles", exact: true })
    .getByRole("button", { name: /^Tiles/u })
    .click();
  await page.getByRole("checkbox", { name: "1 × 1", exact: true }).check();
  await page.getByRole("button", { name: "Close Collections" }).click();
  await page.getByRole("tab", { name: "Image" }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page
      .getByRole("tabpanel", { name: "Image" })
      .getByText("Choose image", { exact: true })
      .click(),
  ]);
  await chooser.setFiles("e2e/fixtures/red.png");
}

export async function paintTile(page: Page) {
  await page.getByRole("tab", { name: "Brush" }).click();
  await page.getByRole("button", { name: "Tile", exact: true }).click();
  const cell = page.getByRole("gridcell");
  await cell.press("Enter");
  await expect(cell).toHaveAccessibleName("Row 1, column 1: Tile");
}

export async function saveHistoricalSwatch(path: string) {
  let current = "";
  // Only the generated catalog snapshot differs in this historical file.
  const project: unknown = JSON.parse(await Bun.file(path).text(), (key, value: unknown) => {
    if (key !== "catalog_entries") {
      return value;
    }
    const entries = tileCatalogEntrySchema.array().parse(value);
    const red = entries.find((entry) => entry.color_id === 4);
    if (typeof red?.rgb !== "string") {
      throw new TypeError("Expected the red photo to generate red tiles");
    }
    current = red.rgb;
    red.rgb = "1818E0";
    return entries;
  });
  await Bun.write(path, JSON.stringify(project));
  return current;
}

export async function addGreenExtra(page: Page) {
  await page.getByRole("tab", { name: "Mosaic" }).click();
  await page.getByRole("button", { name: "Add extra piece" }).click();
  const dialog = page.getByRole("dialog", { name: "Add extra piece" });
  const search = dialog.getByRole("searchbox");
  await search.fill("3070b");
  await search.press("Enter");
  await dialog.getByRole("button", { name: /Part 3070b · Green \(2\)/u }).click();
}
