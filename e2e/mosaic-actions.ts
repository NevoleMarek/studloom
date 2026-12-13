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
