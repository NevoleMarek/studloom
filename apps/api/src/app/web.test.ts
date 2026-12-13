import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Hono } from "hono";
import { withWeb } from "@api/app/web";

let dist: string;
let app: ReturnType<typeof withWeb>;

beforeAll(async () => {
  dist = await mkdtemp(path.join(tmpdir(), "web-dist-"));
  await Bun.write(path.join(dist, "index.html"), "<div id=root></div>");
  await Bun.write(path.join(dist, "app.js"), "console.log(1)");
  // The serveStatic root is relative to the working directory.
  app = withWeb(new Hono(), path.relative(process.cwd(), dist));
});
afterAll(async () => {
  await rm(dist, { recursive: true });
});

test("a deep link gets the web app's index.html", async () => {
  const response = await app.request("/build/7");

  expect(response.status).toBe(200);
  expect(await response.text()).toBe("<div id=root></div>");
});

test("a built file is served as itself, not as the web app", async () => {
  const response = await app.request("/app.js");

  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("javascript");
});

test.each(["/api/nope", "/v1/nope", "/missing.js"])(
  "%s is a JSON 404, not the web app",
  async (url) => {
    const response = await app.request(url);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ detail: "Not Found" });
  },
);

test("without a built web app a deep link is a JSON 503", async () => {
  const response = await withWeb(new Hono()).request("/build/7");

  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ detail: "The web app is not built" });
});
