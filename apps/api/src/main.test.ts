import { expect, test } from "bun:test";
import { Buffer } from "node:buffer";
import {
  brickLinkExportSchema,
  mosaicResponseSchema,
  mosaicSelectionResponseSchema,
  partCatalogResponseSchema,
} from "@lego-art/shared";
import { createMosaicRepository } from "@api/domains/mosaics/memory-repository";
import { demoMosaic } from "@api/domains/mosaics/demo";
import { createApp } from "@api/main";

const mosaicCache = createMosaicRepository();
const app = createApp({
  mosaics: mosaicCache,
  version: "test",
  log: () => {},
  assetBaseUrl: "/assets",
  catalogPath: null,
});
const mosaicPath = "/v1/mosaics";
const query = "?width=32&height=32&allowed=3070b:0";
const redPixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC",
  "base64",
);
async function responseJson(pending: Response | Promise<Response>): Promise<unknown> {
  const response = await pending;
  return response.json();
}
async function status(pending: Response | Promise<Response>) {
  const response = await pending;
  return response.status;
}
async function post(url: string, body: NonNullable<RequestInit["body"]>) {
  return app.request(url, { method: "POST", body });
}
async function jsonPost(url: string, body: unknown) {
  return post(url, JSON.stringify(body));
}

test("public health and cross-origin mosaic uploads are available at the original paths", async () => {
  expect(await responseJson(app.request("/health"))).toEqual({ status: "ok" });
  const response = await app.request(mosaicPath, {
    method: "OPTIONS",
    headers: {
      origin: "https://example.org",
      "access-control-request-method": "POST",
      "access-control-request-headers": "content-type,x-request-id",
    },
  });
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("OK");
  expect(response.headers.get("access-control-allow-origin")).toBe("*");
  expect(response.headers.get("access-control-allow-methods")).toContain("POST");
  expect(response.headers.get("access-control-allow-headers")).toContain("x-request-id");
});

test("the permanent demo supplies all 256 pieces, their assets and checkerboard colors", async () => {
  const demo = mosaicResponseSchema.parse(await responseJson(app.request(`${mosaicPath}/demo`)));
  expect(demo).toMatchObject({
    width: 16,
    height: 16,
    piece_count: 256,
    id: "demo",
    asset_base_url: "/assets",
  });
  expect(demo.cells.slice(0, 4).map((cell) => cell.c)).toEqual([0, 0, 4, 4]);
});

test.each(["", "/bricklink", "/bricklink.xml", "/bricklink-omissions.csv"])(
  "an expired mosaic returns 404 at its %s endpoint",
  async (suffix) => {
    expect(await status(app.request(`${mosaicPath}/expired${suffix}`))).toBe(404);
  },
);

test("a UTF-8 BOM before selection JSON returns the invalid selection response", async () => {
  const response = await post(
    `${mosaicPath}/selections`,
    Buffer.from('\uFEFF{"allowed":["3070b:0"]}'),
  );
  expect(response.status).toBe(422);
  expect(await response.json()).toEqual({
    detail:
      "Supply allowed keys or all_supported=true and optional excluded keys, with optional basic, printed or theme:<id> collections.",
  });
});

function paintedImage() {
  const form = new FormData();
  form.set("image", new Blob([redPixel]), "pixel.png");
  form.set("piece_type_mask", JSON.stringify({ width: 32, height: 32, cells: "1".repeat(1024) }));
  return form;
}

test("a painted red photo caches only the generated mosaic using the remaining red tile design", async () => {
  const selected = await jsonPost(`${mosaicPath}/selections`, {
    collections: ["basic"],
    all_supported: true,
    excluded: ["3070b:4", "3068b:4", "98138:4"],
  });
  expect(selected.status).toBe(201);
  const token = mosaicSelectionResponseSchema.parse(await selected.json());
  expect(token.entry_count).toBe(98);
  const response = await post(
    `${mosaicPath}?width=32&height=32&selection_id=${token.id}&collections=basic&crop_x=0&crop_y=0&crop_width=1&crop_height=1&baseplate_color_id=15&fill_strategy=fewer_pieces`,
    paintedImage(),
  );
  expect(response.status).toBe(201);
  const mosaic = mosaicResponseSchema.parse(await response.json());
  expect(mosaic).toMatchObject({
    piece_count: 512,
    baseplate_size: 32,
    baseplate_color_id: 15,
    fill_strategy: "fewer_pieces",
    asset_base_url: "/assets",
  });
  expect(new Set(mosaic.cells.map((cell) => `${cell.p}:${cell.c}`))).toEqual(new Set(["3069b:4"]));
  expect({
    retrieved: await responseJson(app.request(`${mosaicPath}/${mosaic.id}`)),
    cached: mosaicCache.getMosaic(mosaic.id),
  }).toEqual({ retrieved: mosaic, cached: mosaic });
});

test("an uploaded build restores with a fresh exportable ID and identical placed pieces", async () => {
  const mosaic = mosaicResponseSchema.parse(await responseJson(post(mosaicPath + query, redPixel)));
  const { width, height, baseplate_size, baseplate_color_id, fill_strategy, placements } = mosaic;
  const opened = await jsonPost(`${mosaicPath}/restore`, {
    width,
    height,
    baseplate_size,
    baseplate_color_id,
    fill_strategy,
    placements,
  });
  expect(opened.status).toBe(201);
  const restored = mosaicResponseSchema.parse(await opened.json());
  expect(restored.id).not.toBe(mosaic.id);
  expect(restored).toEqual({ ...mosaic, id: restored.id });
  const xml = await app.request(`${mosaicPath}/${restored.id}/bricklink.xml`);
  expect(xml.headers.get("content-disposition")).toBe(
    'attachment; filename="mosaic-bricklink.xml"',
  );
  expect(await xml.text()).toContain("<MINQTY>1024</MINQTY>");
});

const exportPath = `${mosaicPath}/demo/bricklink`;
const extras = {
  extras: [
    { part_id: "unknown", color_id: 4, quantity: 5 },
    { part_id: "3070b", color_id: 0, quantity: 2 },
  ],
};
test("every starter catalog pair can be added to a BrickLink wanted list", async () => {
  const page = partCatalogResponseSchema.parse(
    await responseJson(app.request("/v1/catalog/parts?limit=200")),
  );
  expect(page.entries).toHaveLength(page.total);
  const extraPieces = page.entries.map(({ part_id, color_id }) => ({
    part_id,
    color_id,
    quantity: 1,
  }));
  const report = brickLinkExportSchema.parse(
    await responseJson(jsonPost(exportPath, { extras: extraPieces })),
  );
  expect(report.omissions).toEqual([]);
  expect(report.mapped_pieces).toBe(256 + page.total);
});

test("extras contribute mapped pieces and omitted quantities only on the requested export", async () => {
  const report = brickLinkExportSchema.parse(await responseJson(jsonPost(exportPath, extras)));
  expect(report.total_pieces).toBe(263);
  expect(report.mapped_pieces).toBe(258);
  const csv = await jsonPost(`${exportPath}-omissions.csv`, extras);
  expect(csv.headers.get("content-type")).toContain("text/csv");
  expect(await csv.text()).toContain("unknown,4,5,");
  expect(await responseJson(app.request(exportPath))).toMatchObject({ total_pieces: 256 });
});

test("an XML download with omissions requires explicit partial consent", async () => {
  expect(await status(jsonPost(`${exportPath}.xml`, extras))).toBe(409);
  const partial = await jsonPost(`${exportPath}.xml?allow_partial=true`, extras);
  expect(partial.headers.get("content-disposition")).toBe(
    'attachment; filename="mosaic-bricklink-partial.xml"',
  );
  expect(await partial.text()).toContain("<MINQTY>130</MINQTY>");
});

test.each([null, "{}", '{"extras":null}'])(
  "a BrickLink POST with %p instead of an extras array returns 422",
  async (body) => {
    const response = await app.request(exportPath, { method: "POST", body });
    expect(response.status).toBe(422);
  },
);

test("a BrickLink POST with an empty extras array returns the placed inventory", async () => {
  const response = await jsonPost(exportPath, { extras: [] });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual(await responseJson(app.request(exportPath)));
});

test.each([-1, 0.5, 100_000])("an invalid extra quantity %d returns 422", async (quantity) => {
  expect(
    await status(jsonPost(exportPath, { extras: [{ part_id: "3070b", color_id: 0, quantity }] })),
  ).toBe(422);
});

test.each([
  ["baseplate_size=48&width=48&height=192", "height", "less_than_equal"],
  ["baseplate_size=32&width=0&height=32", "width", "greater_than_equal"],
  ["baseplate_size=32&width=64.5&height=32", "width", "int_parsing"],
  ["baseplate_size=32.5&width=64&height=32", "baseplate_size", "int_parsing"],
])("invalid board %s identifies the invalid field and reason", async (input, name, type) => {
  const response = await post(`${mosaicPath}?allowed=3070b:0&${input}`, redPixel);
  expect(response.status).toBe(422);
  expect(await response.json()).toMatchObject({ detail: [{ loc: ["query", name], type }] });
});

test.each([
  "width=32&height=48&allowed=3070b:0",
  "width=32&height=32&baseplate_size=48&allowed=3070b:0",
  "width=32&height=32&allowed=3070b:0&baseplate_color_id=71",
  "width=32&height=32&allowed=3070b:0&max_copies_per_part=0",
  "width=32&height=32",
  "width=32&height=32&allowed=3070b:0&selection_id=both",
  "width=32&height=32&allowed=3070b:0&crop_x=0",
  "width=32&height=32&allowed=3070b:0&crop_x=0.1&crop_y=0&crop_width=1&crop_height=1",
  "width=32&height=32&allowed=3070b:0&fill_strategy=unsupported",
  "width=32&height=32&allowed=3070b:0&collections=invalid",
])("invalid generation settings %s return 422", async (input) => {
  expect(await status(post(`${mosaicPath}?${input}`, redPixel))).toBe(422);
});

test.each([
  { allowed: ["3070b:0"], all_supported: true },
  { allowed: ["3070b:0"], excluded: ["3070b:4"] },
  { allowed: ["unknown:0"] },
  { allowed: ["3070b:0"], collections: ["printed"] },
  { allowed: ["98138pb01:0"] },
  { allowed: ["bad key"] },
  { all_supported: true, collections: [] },
])("a selection with %j returns 422", async (body) => {
  expect(await status(jsonPost(`${mosaicPath}/selections`, body))).toBe(422);
});

test("a token rejects changed collections and an unknown token returns 404", async () => {
  const selected = await jsonPost(`${mosaicPath}/selections`, {
    allowed: ["3070b:0"],
    collections: ["basic"],
  });
  const token = mosaicSelectionResponseSchema.parse(await selected.json());
  const start = `${mosaicPath}?width=32&height=32&selection_id=`;
  expect(await status(post(`${start}${token.id}&collections=printed`, redPixel))).toBe(422);
  expect(await status(post(`${start}expired`, redPixel))).toBe(404);
});

test.each([
  [{ p: "missing" }, "missing a part/color"],
  [{ height_ldu: 24 }, "catalog geometry"],
  [{ width: 2 }, "catalog geometry"],
  [{ x: 32 }, "cover the board"],
  [{ x: 1 }, "cover the board"],
  [{ id: "1" }, "unique IDs"],
])("a saved placement changed to %j is rejected with %s", async (change, reason) => {
  const placements = Array.from({ length: 1024 }, (_unused, index) => ({
    id: String(index),
    p: "3070b",
    c: 4,
    x: index % 32,
    y: Math.floor(index / 32),
    width: 1,
    height: 1,
    rotation: 0,
    height_ldu: 8,
    top_connection: "flat",
  }));
  const modified = [{ ...placements[0], ...change }, ...placements.slice(1)];
  const response = await jsonPost(`${mosaicPath}/restore`, {
    width: 32,
    height: 32,
    baseplate_size: 32,
    placements: modified,
  });
  expect(response.status).toBe(422);
  expect(await response.text()).toContain(reason);
});

test.each([
  [`${mosaicPath}/restore`, 8 * 1024 * 1024],
  [`${mosaicPath}/selections`, 1024 * 1024],
  [mosaicPath + query, 25 * 1024 * 1024],
  [`${mosaicPath}/demo/bricklink`, 8 * 1024 * 1024],
])("streaming bodies over the %s limit return 413 without Content-Length", async (url, limit) => {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(limit));
      controller.enqueue(new Uint8Array(1));
      controller.close();
    },
  });
  expect(await status(post(url, stream))).toBe(413);
});

test("invalid query fields are reported together, including indexed collection keys", async () => {
  const response = await post(
    `${mosaicPath}?height=0&collections=basic&collections=none&crop_x=undefined`,
    redPixel,
  );
  expect(await response.json()).toMatchObject({
    detail: [
      { type: "missing", loc: ["query", "width"] },
      { type: "greater_than_equal", loc: ["query", "height"] },
      { type: "string_pattern_mismatch", loc: ["query", "collections", 1] },
      { type: "float_parsing", loc: ["query", "crop_x"] },
    ],
  });
});

test("a cached build without mapped pieces cannot download an empty wanted list with partial consent", async () => {
  const mosaics = createMosaicRepository();
  mosaics.saveMosaic(unmappedBuild());
  const withoutMappings = createApp({ version: "test", log: () => {}, catalogPath: null, mosaics });
  const response = await withoutMappings.request(
    "/v1/mosaics/unmapped/bricklink.xml?allow_partial=true",
  );
  expect(response.status).toBe(422);
  expect(await response.json()).toEqual({
    detail: "No mapped physical pieces are available to export.",
  });
});

function unmappedBuild() {
  const demo = demoMosaic("");
  for (const piece of demo.placements) {
    piece.p = "unknown";
  }
  for (const cell of demo.cells) {
    cell.p = "unknown";
  }
  return { ...demo, id: "unmapped" };
}
