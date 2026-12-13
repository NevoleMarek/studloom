import { expect, test } from "bun:test";
import { buildApp } from "./build-app";

const docs = buildApp({ version: "test", log: () => {} });

test("the public schema describes mosaic inputs, exports and catalog downloads", async () => {
  const response = await docs.request("/openapi.json");
  expect(response.status).toBe(200);
  expect(response.headers.get("Content-Type")).toContain("application/json");
  expect(await response.json()).toMatchObject({
    openapi: "3.1.0",
    info: { title: "Studloom API", version: "1" },
    paths: {
      "/health": { get: expect.any(Object) },
      "/v1/mosaics": {
        post: {
          parameters: expect.arrayContaining([
            expect.objectContaining({ name: "width", in: "query" }),
          ]),
        },
      },
      "/v1/mosaics/{mosaic_id}/bricklink.xml": {
        get: expect.any(Object),
        post: expect.any(Object),
      },
      "/v1/catalog/artwork/{digest}/{part_id}/{color_id}.png": { get: expect.any(Object) },
    },
    components: {
      schemas: { MosaicResponse: expect.any(Object), BrickLinkExport: expect.any(Object) },
    },
  });
});

test.each([
  [
    "/docs",
    "Studloom API - Swagger UI",
    [
      "url: '/openapi.json'",
      "window.location.origin + '/docs/oauth2-redirect'",
      "swagger-ui-bundle.js",
    ],
  ],
  ["/redoc", "Studloom API - ReDoc", ['<redoc spec-url="/openapi.json">', "redoc.standalone.js"]],
  [
    "/docs/oauth2-redirect",
    "Swagger UI: OAuth2 Redirect",
    ["window.opener.swaggerUIRedirectOauth2", "oauth2.callback(", "window.close()"],
  ],
] as const)("the %s page launches its documented UI", async (route, title, expected) => {
  const response = await docs.request(route);
  expect(response.status).toBe(200);
  expect(response.headers.get("Content-Type")).toContain("text/html");
  const html = await response.text();
  expect(html).toContain(`<title>${title}</title>`);
  for (const fragment of expected) {
    expect(html).toContain(fragment);
  }
});

test.each(["/openapi.json", "/docs", "/docs/oauth2-redirect", "/redoc"])(
  "a trailing slash on %s redirects without losing the query",
  async (route) => {
    const response = await docs.request(`http://testserver${route}/?view=test`);
    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe(`http://testserver${route}?view=test`);
  },
);

test("documentation supports HEAD and refuses writes", async () => {
  const head = await docs.request("/docs", { method: "HEAD" });
  expect(head.status).toBe(200);
  expect(await head.text()).toBe("");
  const post = await docs.request("/docs", { method: "POST" });
  expect(post.status).toBe(405);
  expect(post.headers.get("Allow")).toBe("GET, HEAD");
  expect(await post.json()).toEqual({ detail: "Method Not Allowed" });
});
