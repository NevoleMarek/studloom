import { type Locator, expect, test } from "@playwright/test";

async function checkCard(card: Locator, viewportWidth: number) {
  const image = card.locator("img");
  await image.evaluate(async (photo: HTMLImageElement) => photo.decode());
  const bounds = await card.evaluate((button) => {
    const range = document.createRange();
    range.selectNodeContents(button);
    const cardBox = button.getBoundingClientRect();
    const content = range.getBoundingClientRect();
    return {
      left: cardBox.left,
      right: cardBox.right,
      overflow: Math.max(
        cardBox.left - content.left,
        content.right - cardBox.right,
        cardBox.top - content.top,
        content.bottom - cardBox.bottom,
      ),
    };
  });
  expect(bounds.left).toBeGreaterThanOrEqual(0);
  expect(bounds.right).toBeLessThanOrEqual(viewportWidth);
  expect(bounds.overflow).toBeLessThanOrEqual(1);
  await expect(image).toBeVisible();
}

for (const viewport of [
  { width: 360, height: 640 },
  { width: 1280, height: 800 },
]) {
  test(`each example photo and title fits inside its clickable card at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    const cards = page.getByRole("region", { name: "Example gallery" }).getByRole("button");
    await expect(cards).toHaveCount(5);
    await page.evaluate(async () => document.fonts.ready);
    const examples = await cards.all();
    await Promise.all(examples.map(async (card) => checkCard(card, viewport.width)));
    const last = cards.last();
    await last.click({ trial: true });
    await expect(last).toBeInViewport({ ratio: 1 });
  });
}

test("the Kingfisher gallery thumbnail shows the bird’s orange breast against blue water", async ({
  page,
}) => {
  await page.goto("/");
  const photo = page.getByRole("button", { name: "Kingfisher in pixels" }).locator("img");
  await photo.evaluate(async (image: HTMLImageElement) => image.decode());
  const thumbnail = await photo.screenshot();
  const colors = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Could not sample thumbnail");
    }
    context.drawImage(image, 0, 0);
    return [1 / 6, 1 / 2].map((position) => {
      const pixelX = Math.floor(image.width * position);
      const pixelY = Math.floor(image.height * position);
      return context.getImageData(pixelX, pixelY, 1, 1).data.join(",");
    });
  }, thumbnail.toString("base64"));
  expect(colors).toEqual(["164,214,223,255", "237,138,37,255"]);
});
