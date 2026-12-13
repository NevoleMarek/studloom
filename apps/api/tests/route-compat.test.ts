import { expect, test } from "bun:test";
import { createApp } from "@api/main";
import { withWeb } from "@api/app/web";

const app = withWeb(createApp({ version: "test", catalogPath: null, log: () => {} }));

test.each([
  ["/v1/mosaics", "GET", "POST"],
  ["/v1/mosaics/selections", "DELETE", "POST"],
  ["/v1/mosaics/demo/bricklink", "OPTIONS", "POST"],
  ["/v1/catalog/artwork/digest/part/4.png", "PUT", "GET"],
])("%s rejects %s with 405 and Allow %s", async (path, method, allow) => {
  const response = await app.request(path, { method });
  expect(response.status).toBe(405);
  expect(response.headers.get("Allow")).toBe(allow);
  expect(await response.json()).toEqual({ detail: "Method Not Allowed" });
});

test("HEAD on health rejects the method and sends an empty response body", async () => {
  const response = await app.request("/health", { method: "HEAD" });
  expect(response.status).toBe(405);
  expect(response.headers.get("Allow")).toBe("GET");
  expect(await response.text()).toBe("");
});

test.each([
  ["POST", "/health/", "/health"],
  ["POST", "/health/%2F", "/health"],
  ["HEAD", "/health%2F", "/health"],
  ["POST", "/v1/mosaics/demo///", "/v1/mosaics/demo"],
])("%s %s redirects to %s with its original query", async (method, path, canonical) => {
  const response = await app.request(`http://testserver${path}?q=a%2Fb&q=x+y`, { method });
  expect(response.status).toBe(307);
  expect(response.headers.get("Location")).toBe(`http://testserver${canonical}?q=a%2Fb&q=x+y`);
  expect(await response.text()).toBe("");
});

test.each([
  ["/v1%2Fcatalog/designs", "/v1/catalog/designs"],
  ["/v1/mosaics%2Fdemo", "/v1/mosaics/demo"],
])("GET %s returns the canonical response", async (encoded, canonical) => {
  const response = await app.request(encoded);
  expect(response.status).toBe(200);
  const expected = await app.request(canonical);
  expect(await response.json()).toEqual(await expected.json());
});

test("an encoded selection route receives the POST body", async () => {
  const response = await app.request("/v1%2Fmosaics/selections", {
    method: "POST",
    body: JSON.stringify({ allowed: ["3070b:0"] }),
  });
  expect(response.status).toBe(201);
  expect(await response.json()).toMatchObject({ entry_count: 1 });
});

test.each(["/v1/mosaics/selections", "/v1/mosaics/a%252Fb"])(
  "GET %s resolves the matching mosaic ID route",
  async (path) => {
    const response = await app.request(path);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      detail: "Mosaic not found or no longer in this server's cache.",
    });
  },
);

test.each([
  "/health/foo",
  "/health%2Ffoo",
  "/v1/unknown/",
  "/v1/catalog/artwork/digest/part/nested/4.png",
  "/v1/mosaics/a%2Fb",
])("%s returns the API's route-not-found detail", async (path) => {
  const response = await app.request(path);
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ detail: "Not Found" });
});
