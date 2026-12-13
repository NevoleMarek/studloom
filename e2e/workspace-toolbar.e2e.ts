import { type Locator, type Page, expect, test } from "@playwright/test";

async function checkAlignment(page: Page, tab: string, label: string) {
  await page.getByRole("tab", { name: tab, exact: true }).click();
  const toolbar = page
    .getByRole("tabpanel", { name: tab, exact: true })
    .getByRole("group", { name: label, exact: true });
  await expect(toolbar).toBeVisible();
  await checkControl(toolbar, tab);
  const bounds = await visibleBounds(toolbar);
  const tabs = await visibleBounds(page.getByRole("tablist", { name: "Workspace views" }));
  expect(Math.abs(bounds.y - (tabs.y + tabs.height)), tab).toBeLessThan(3);
  expect(Math.abs(bounds.x - tabs.x), tab).toBeLessThan(2);
  expect(bounds.x + bounds.width, tab).toBeLessThanOrEqual(tabs.x + tabs.width + 2);
}

async function visibleBounds(element: Locator) {
  const box = await element.boundingBox();
  if (!box) {
    throw new Error(`Missing bounds for ${element.toString()}`);
  }
  return box;
}

async function checkReplaceImage(toolbar: Locator) {
  const replace = toolbar.getByText("Replace image", { exact: true });
  await expect(replace).toBeVisible();
  const bounds = await visibleBounds(replace);
  expect(bounds.width).toBeLessThan(160);
}

async function changeStrategy(toolbar: Locator) {
  const strategy = toolbar.getByRole("combobox", { name: "Fill strategy" });
  await strategy.focus();
  const generated = toolbar.page().waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname.endsWith("/v1/mosaics") &&
      url.searchParams.get("fill_strategy") === "fewer_pieces"
    );
  });
  await strategy.selectOption("fewer_pieces");
  const response = await generated;
  expect(response.ok()).toBe(true);
  await expect(toolbar.page().getByText("Updating mosaic… Previous image shown.")).toHaveCount(0);
  await expect(strategy).toBeFocused();
  await expect(strategy).toHaveValue("fewer_pieces");
}

async function checkControl(toolbar: Locator, tab: string) {
  if (tab === "Image") {
    await checkReplaceImage(toolbar);
  } else if (tab === "Brush") {
    await toolbar.getByRole("button", { name: "Rectangle", exact: true }).click();
    await expect(toolbar.getByRole("button", { name: "Rectangle", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  } else if (tab === "Mosaic") {
    await changeStrategy(toolbar);
    await toolbar.getByRole("button", { name: "Original crop" }).click();
    await expect(toolbar.getByRole("button", { name: "Original crop" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  } else {
    await toolbar.getByRole("checkbox", { name: "Sort by color" }).check();
    await expect(toolbar.getByRole("button", { name: "Copy XML" })).toBeEnabled();
    await expect(toolbar.getByRole("link", { name: /Open BrickLink/u })).toBeVisible();
  }
}

for (const width of [360, 1280]) {
  test(`at ${width}px the active editing controls align directly below the workspace tabs`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: "Record room and piano keys" }).click();
    await expect(page.getByRole("group", { name: /stud mosaic/u })).toBeVisible();
    await expect(
      page.getByRole("status").filter({ hasText: "Missing from this catalog" }),
    ).toBeVisible();
    await checkAlignment(page, "Image", "Image controls");
    await checkAlignment(page, "Brush", "Brush controls");
    await checkAlignment(page, "Mosaic", "Mosaic controls");
    await checkAlignment(page, "Buying List", "Buying list controls");
  });
}

async function enterInvalidLimit(page: Page) {
  await page.getByRole("tab", { name: "Mosaic" }).click();
  const toolbar = page.getByRole("group", { name: "Mosaic controls" });
  await toolbar.getByRole("checkbox", { name: "Limit repeated pieces" }).check();
  const limit = toolbar.getByRole("spinbutton", { name: "Maximum copies per part and color" });
  await limit.fill("0");
  await limit.press("Enter");
  return limit;
}

test("on mobile an invalid copy limit in Settings returns to the Mosaic field", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  const limit = await enterInvalidLimit(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Settings" })
    .getByRole("button", { name: "Edit copy limit" })
    .click();
  await expect(limit).toBeFocused();
  await expect(limit).toHaveAccessibleDescription("Enter a whole number from 1 to 1024.");
});
