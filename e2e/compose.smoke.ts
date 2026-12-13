import { expect, test } from "bun:test";

const web = new URL(`http://127.0.0.1:${Bun.env.APP_PORT}/`);

test("the published API port serves the expected build", async () => {
  const response = await fetch(`http://127.0.0.1:${Bun.env.PORT}/api/health`);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ status: "ok", version: Bun.env.GIT_SHA });
});

test("the published web port serves the SPA and its referenced JavaScript and CSS", async () => {
  const page = await fetch(web);
  expect(page.status).toBe(200);
  expect(page.headers.get("content-type")).toContain("text/html");
  const scripts: string[] = [];
  const styles: string[] = [];
  const entry = new HTMLRewriter()
    .on('script[type="module"][src]', {
      element: (tag) => {
        scripts.push(tag.getAttribute("src") ?? "");
      },
    })
    .on('link[rel~="stylesheet"][href]', {
      element: (tag) => {
        styles.push(tag.getAttribute("href") ?? "");
      },
    });
  await entry.transform(page).text();
  expect(scripts.length).toBeGreaterThan(0);
  expect(styles.length).toBeGreaterThan(0);
  await Promise.all(
    [...scripts, ...styles].map(async (href) => {
      const url = new URL(href, web);
      expect(url.origin).toBe(web.origin);
      const asset = await fetch(url);
      expect(asset.status).toBe(200);
      expect(asset.headers.get("content-type")).toContain(
        scripts.includes(href) ? "javascript" : "text/css",
      );
      const body = await asset.arrayBuffer();
      expect(body.byteLength).toBeGreaterThan(0);
    }),
  );
});
