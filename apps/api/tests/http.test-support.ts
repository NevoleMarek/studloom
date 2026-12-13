import { expect } from "bun:test";
import { mosaicResponseSchema, mosaicSelectionResponseSchema } from "@lego-art/shared";
import { createApp } from "@api/main";

export function serveMosaics(catalogPath: string | null, assetBaseUrl = "") {
  const app = createApp({ catalogPath, assetBaseUrl, version: "test", log: () => {} });
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: app.fetch });
  return {
    request: async (path: string, options?: RequestInit) =>
      fetch(new URL(path, server.url), options),
    async [Symbol.asyncDispose]() {
      await server.stop(true);
    },
  };
}

export function postJson(value: unknown) {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  };
}

export function postPng(body: Buffer) {
  return { method: "POST", headers: { "Content-Type": "image/png" }, body: new Uint8Array(body) };
}

export type MosaicServer = ReturnType<typeof serveMosaics>;

export async function select(server: MosaicServer, selection: unknown) {
  const response = await server.request("/v1/mosaics/selections", postJson(selection));
  expect(response.status).toBe(201);
  return mosaicSelectionResponseSchema.parse(await response.json());
}

export async function createdMosaic(response: Response) {
  expect(response.status).toBe(201);
  return mosaicResponseSchema.parse(await response.json());
}

export async function wantedList(server: MosaicServer, id: string) {
  const response = await server.request(`/v1/mosaics/${id}/bricklink.xml`);
  expect(response.status).toBe(200);
  const xml = await response.text();
  return xml.trim().replaceAll(/>\s+</gu, "><");
}
