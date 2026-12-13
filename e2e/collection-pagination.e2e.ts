import { type Page, expect, test } from "@playwright/test";
import { partCatalogResponseSchema } from "@lego-art/shared";

async function servePrintedCollection(page: Page) {
  const response = await page.request.get("/v1/catalog/parts?q=3070b&limit=1");
  const [tile] = partCatalogResponseSchema.parse(await response.json()).entries;
  if (!tile) {
    throw new Error("Missing tile in starter catalog");
  }
  const entries = Array.from({ length: 201 }, (_unused, index) => ({
    ...tile,
    decorated: true,
    part_id: `print-${index + 1}`,
    part_name: `Pattern ${index + 1}`,
  }));
  await page.route("**/v1/catalog/themes", async (route) =>
    route.fulfill({
      json: {
        revision: "page-test",
        entries: [
          {
            theme_id: 900,
            parent_id: null,
            name: "Patterns",
            path: "Patterns",
            ready_count: entries.length,
          },
        ],
      },
    }),
  );
  const offsets: number[] = [];
  await page.route(
    (url) =>
      url.pathname === "/v1/catalog/parts" && url.searchParams.get("collections") === "theme:900",
    async (route) => {
      const query = new URL(route.request().url()).searchParams;
      const offset = Number(query.get("offset"));
      const limit = Number(query.get("limit"));
      offsets.push(offset);
      return route.fulfill({
        json: {
          revision: "page-test",
          offset,
          limit,
          total: entries.length,
          entries: entries.slice(offset, offset + limit),
        },
      });
    },
  );
  return offsets;
}

async function openPrintedCollection(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Collections", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Collections" });
  await dialog
    .getByRole("treeitem", { name: "Patterns (theme 900)" })
    .getByRole("button", { name: /^Patterns/u })
    .click();
  return dialog;
}

test("scrolling to the end of a decorated collection appends the remaining pieces once", async ({
  page,
}) => {
  const offsets = await servePrintedCollection(page);
  const dialog = await openPrintedCollection(page);
  await expect(dialog.getByText("1–200 of 201 part/color combinations")).toBeVisible();
  const more = dialog.getByRole("button", { name: "Load more pieces" });
  await expect(more).not.toBeInViewport();
  await dialog.getByRole("checkbox", { name: /^Pattern 1 ·/u }).hover();
  await page.mouse.wheel(0, 100_000);
  await expect(dialog.getByText("1–201 of 201 part/color combinations")).toBeVisible();
  await expect(dialog.getByRole("checkbox", { name: /^Pattern 201 ·/u })).toBeVisible();
  expect(offsets).toEqual([0, 200]);
});
