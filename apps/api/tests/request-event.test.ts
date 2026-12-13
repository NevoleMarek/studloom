import { expect, test } from "bun:test";
import { createApp } from "@api/main";
import { withWeb } from "@api/app/web";
import type { LogEvent } from "@api/app/request-event";

const events: LogEvent[] = [];
const app = withWeb(
  createApp({
    version: "1.2.3",
    catalogPath: null,
    log: (event) => {
      events.push(event);
    },
  }).post("/crash/:id", async (c) => {
    const cause = Object.assign(new Error("SELECT secret FROM records WHERE id = ?"), {
      params: ["private-bound-value"],
    });
    throw new TypeError(await c.req.text(), { cause });
  }),
);

const eventFor = (requestId: string) => events.find((event) => event.request_id === requestId);

test("a request logs one event with the responding route and echoes the given X-Request-ID", async () => {
  const response = await app.request("/v1/mosaics/demo", { headers: { "x-request-id": "abc" } });

  expect(response.headers.get("x-request-id")).toBe("abc");
  expect(events.filter((event) => event.request_id === "abc")).toEqual([
    {
      level: "info",
      event: "request",
      method: "GET",
      path: "/v1/mosaics/:id",
      status: 200,
      duration_ms: expect.any(Number),
      request_id: "abc",
    },
  ]);
});

test.each([
  {},
  { "x-request-id": "" },
  { "x-request-id": "x".repeat(129) },
  { "x-request-id": "a,b" },
  { "x-request-id": "a b" },
])("the X-Request-ID in %p is replaced by a generated one", async (headers) => {
  const response = await app.request("/v1/mosaics/demo", { headers });

  const requestId = String(response.headers.get("x-request-id"));
  expect(requestId).toMatch(/^[0-9a-f-]{36}$/u);
  expect(eventFor(requestId)).toBeDefined();
});

test("an unexpected error is a bare 500 with the request ID, logged by class, never its message", async () => {
  const response = await app.request("/crash/secret-id?filter=secret-filter", {
    method: "POST",
    headers: { "x-request-id": "crash" },
    body: "secret upload",
  });

  expect(response.status).toBe(500);
  expect(response.headers.get("x-request-id")).toBe("crash");
  expect(await response.json()).toEqual({ detail: "Internal Server Error" });
  const matching = events.filter((event) => event.request_id === "crash");
  expect(matching).toHaveLength(1);
  expect(matching[0]).toMatchObject({
    level: "error",
    status: 500,
    path: "/crash/:id",
    error: "TypeError",
    cause: "Error",
  });
  const serialized = JSON.stringify(matching[0]);
  expect(serialized).not.toContain("secret");
  expect(serialized).not.toContain("private-bound-value");
});

test.each([
  ["GET", "/api/nope"],
  ["DELETE", "/unknown-secret-id"],
])("%s %s is a JSON 404", async (method, path) => {
  const response = await app.request(path, { method });
  const log = eventFor(String(response.headers.get("x-request-id")));
  expect(log).toBeDefined();
  expect(log?.path).not.toContain(path);

  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ detail: "Not Found" });
});

test("health answers with the version and logs no event", async () => {
  const response = await app.request("/api/health", { headers: { "x-request-id": "health" } });

  expect(await response.json()).toEqual({ status: "ok", version: "1.2.3" });
  expect(eventFor("health")).toBeUndefined();
});
