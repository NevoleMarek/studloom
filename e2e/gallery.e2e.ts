import { type Locator, expect, test } from "@playwright/test";

const style = async (element: Locator, property: "color" | "backgroundColor") =>
  element.evaluate((node, name) => getComputedStyle(node)[name], property);

const button = (panel: Locator) => panel.getByRole("button", { name: "Default", exact: true });
const heading = (panel: Locator) => panel.getByRole("heading", { level: 1 }).first();

async function expectComponents(panel: Locator) {
  await expect(panel.getByRole("button", { name: "Secondary loading" })).toBeDisabled();
  await expect(panel.getByLabel("Invalid")).toHaveAttribute("aria-invalid", "true");
  await expect(panel.getByRole("listitem")).toHaveCount(3);
  await expect(panel.getByText("Nothing here yet")).toBeVisible();
}

test("the mosaic editor loads both Geist fonts in development", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Collections" })).toBeVisible();

  await Promise.all(
    ["Geist Variable", "Geist Mono Variable"].map(async (family) => {
      const faces = await page.evaluate(async (name) => {
        const loaded = await document.fonts.load(`16px "${name}"`, "A");
        return loaded.map((face) => face.status);
      }, family);
      expect(faces, family).toContain("loaded");
    }),
  );
});

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`with the OS in ${colorScheme} mode`, () => {
    test.use({ colorScheme });

    test("the dev gallery renders the real components in a light and a dark theme", async ({
      page,
    }) => {
      await page.goto("/gallery");

      const light = page.getByRole("region", { name: "light theme" });
      const dark = page.getByRole("region", { name: "dark theme" });
      await expectComponents(light);
      await expectComponents(dark);
      expect(await style(button(light), "backgroundColor")).toBe("oklch(0.205 0 0)");
      expect(await style(button(dark), "backgroundColor")).toBe("oklch(0.922 0 0)");
      expect(await style(heading(light), "color")).toBe("oklch(0.145 0 0)");
      expect(await style(heading(dark), "color")).toBe("oklch(0.985 0 0)");
    });

    test("outside a forced theme the page follows the OS colour scheme", async ({ page }) => {
      await page.goto("/gallery");

      expect(await style(page.locator("body"), "backgroundColor")).toBe(
        colorScheme === "dark" ? "oklch(0.145 0 0)" : "oklch(1 0 0)",
      );
    });
  });
}
