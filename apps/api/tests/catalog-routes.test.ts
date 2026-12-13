import { Database } from "bun:sqlite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { buildCatalog } from "@api/domains/ingest/ingest";
import { copyFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import paths from "node:path";
import {
  PALETTE_REVISION,
  partCatalogResponseSchema,
  themeCatalogResponseSchema,
  tileCatalogResponseSchema,
} from "@lego-art/shared";
import { buildApp } from "@api/app/build-app";
import { getCatalogEntries, getSupportedCatalogEntries } from "@api/domains/catalog/repository";
import { createCatalogRoutes } from "@api/domains/catalog/routes";

const directory = paths.join(tmpdir(), `lego-catalog-${crypto.randomUUID()}`);
const path = paths.join(directory, "catalog.sqlite");
const bytes = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WLjmHEAAAAASUVORK5CYII=",
  "base64",
);
const digest = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
const app = buildApp({ version: "test", log: () => {} }).route(
  "/catalog",
  createCatalogRoutes(path),
);
const stub = buildApp({ version: "test", log: () => {} }).route(
  "/catalog",
  createCatalogRoutes(null),
);

const csv = (name: string) => paths.join(import.meta.dir, "fixtures/rebrickable", `${name}.csv`);

async function writeCsv(name: string, rows: string) {
  const file = paths.join(directory, `${name}.csv`);
  await Bun.write(file, rows);
  return file;
}

beforeAll(async () => {
  await mkdir(directory);
  await buildCatalog({
    partCategoriesCsv: csv("part_categories"),
    partsCsv: csv("parts"),
    colorsCsv: csv("colors"),
    elementsCsv: csv("elements"),
    themesCsv: await writeCsv("themes", "id,name,parent_id\n1,Parent,\n2,Child,1\n3,Other,"),
    setsCsv: await writeCsv("sets", "set_num,year,theme_id\nfirst,2020,2\nsecond,2021,2"),
    inventoriesCsv: await writeCsv("inventories", "id,set_num,version\n11,first,1\n12,second,1"),
    inventoryPartsCsv: await writeCsv(
      "inventory_parts",
      "inventory_id,part_num,color_id\n11,98138pb01,0\n12,98138pb01,0\n12,3070b,0",
    ),
    outputDb: path,
    revision: "catalog-test",
  });
  using db = new Database(path);
  const face = {
    image_sha256: digest,
    image_url: `data:image/png;base64,${bytes.toString("base64")}`,
    width: 1,
    height: 1,
    sample_width: 4,
    sample_height: 4,
    samples: Array.from({ length: 16 }, () => "05131D"),
    orientation: "ldraw-x-right-z-up",
    license: "CC BY 4.0",
    sources: [],
  };
  const geometry = {
    brick_family: "tiles",
    dimensions_studs: [1, 1],
    placement_compatibility: "supported",
    height_ldu: 8,
  };
  const update = db.query("UPDATE parts SET compatibility='supported',geometry=? WHERE part_id=?");
  update.run(JSON.stringify(geometry), "3070b");
  update.run(
    JSON.stringify({ ...geometry, decorated: true, artwork_by_color: { "0": face } }),
    "98138pb01",
  );
  db.run("UPDATE colors SET rgb='invalid' WHERE color_id=4");
});
afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

test("the offline tile browser offers square and round tiles with their physical profiles", async () => {
  const response = await stub.request("/catalog/tiles");
  const data = tileCatalogResponseSchema.parse(await response.json());
  expect(data.revision).toBe(`starter-v1:${PALETTE_REVISION}`);
  expect(new Set(data.entries.map((entry) => entry.part_id))).toEqual(
    new Set(["3070b", "3069b", "3068b", "98138"]),
  );
  const byKey = new Map(data.entries.map((entry) => [`${entry.part_id}:${entry.color_id}`, entry]));
  expect(byKey.get("98138:4")).toMatchObject({
    dimensions_studs: [1, 1],
    brick_family: "round-tiles",
    shape_profile: { studs: [], surface: "flat" },
  });
  expect(byKey.has("98138:378")).toBe(false);
});

test("offline plate browsing distinguishes one- and two-stud selectable sizes", async () => {
  const page = await stub.request(
    "/catalog/parts?collections=basic&brick_family=plates&footprint_size=1x2&q=Black",
  );
  const parts = partCatalogResponseSchema.parse(await page.json());
  expect(parts.sizes).toEqual([
    { key: "1x1", ready_count: 1 },
    { key: "1x2", ready_count: 1 },
  ]);
  expect(parts.entries).toMatchObject([{ part_id: "3023", color_id: 0, top_connection: "stud" }]);
});

test("search paginates observed pairs, including a color excluded from image mapping", async () => {
  const page = await app.request("/catalog/parts?q=3070b&offset=1&limit=1");
  const data = partCatalogResponseSchema.parse(await page.json());
  expect(data.total).toBe(2);
  expect(data.entries).toMatchObject([
    {
      color_id: 4,
      placement_compatibility: "unsupported",
      placement_reason: "No usable RGB color for image mapping",
    },
  ]);
  const literal = await app.request("/catalog/parts?q=%25");
  expect(partCatalogResponseSchema.parse(await literal.json()).total).toBe(0);
  expect(
    getSupportedCatalogEntries(new Set(["98138pb01:0"]), undefined, path).map((value) => [
      value.part_id,
      value.color_id,
    ]),
  ).toEqual([["3070b", 0]]);
});

test("decorated search ranks verified prints first and returns no matches within Basic", async () => {
  const copy = paths.join(directory, "decorated.sqlite");
  await copyFile(path, copy);
  using db = new Database(copy);
  // Only the higher color ID has verified artwork, so sorting by color alone would put it last.
  db.run(`UPDATE colors SET rgb='C91A09' WHERE color_id=4;
    UPDATE parts SET geometry=json_remove(json_set(geometry,'$.artwork_by_color.4',
      json_extract(geometry,'$.artwork_by_color.0')),'$.artwork_by_color.0') WHERE part_id='98138pb01'`);
  const routes = createCatalogRoutes(copy);
  const decorated = await routes.request("/parts?decorated=true");
  const page = partCatalogResponseSchema.parse(await decorated.json());
  expect(page.entries.map(({ part_id, color_id }) => [part_id, color_id])).toEqual([
    ["98138pb01", 4],
    ["98138pb01", 0],
  ]);
  const basic = await routes.request("/parts?collections=basic&decorated=true");
  expect(partCatalogResponseSchema.parse(await basic.json())).toMatchObject({
    total: 0,
    entries: [],
  });
});

test("a revised SQLite palette resolves the same selection key to its new color", async () => {
  const revised = paths.join(directory, "revised.sqlite");
  await copyFile(path, revised);
  const keys = new Set(["3070b:0"]);
  expect(getCatalogEntries(keys, revised)[0]?.rgb).toBe("05131D");
  using db = new Database(revised);
  db.run(
    "UPDATE colors SET rgb='AB1020' WHERE color_id=0; UPDATE catalog_meta SET revision='updated' WHERE id=1",
  );
  expect(getCatalogEntries(keys, revised)[0]?.rgb).toBe("AB1020");
});

test("parent theme counts its descendant print once across inventories and collection unions", async () => {
  const response = await app.request("/catalog/themes");
  const navigation = themeCatalogResponseSchema.parse(await response.json());
  expect(navigation.entries).toMatchObject([
    { path: "Other", ready_count: 0 },
    { path: "Parent", ready_count: 1 },
    { path: "Parent › Child", ready_count: 1 },
  ]);
  const url =
    "/catalog/parts?collections=theme:1&collections=theme:2&collections=printed&compatibility=supported";
  const parts = await app.request(url);
  const page = partCatalogResponseSchema.parse(await parts.json());
  expect(page.total).toBe(1);
  expect(page.entries).toMatchObject([{ part_id: "98138pb01", color_id: 0 }]);
  const selected = getSupportedCatalogEntries(new Set(), ["basic", "theme:1"], path);
  expect(selected.map((value) => [value.part_id, value.color_id])).toEqual([
    ["3070b", 0],
    ["98138pb01", 0],
  ]);
});

test("the catalog serves the observed print's immutable PNG only for its matching digest and color", async () => {
  const parts = await app.request("/catalog/parts?collections=printed");
  const page = partCatalogResponseSchema.parse(await parts.json());
  const url = page.entries[0]?.artwork?.image_url;
  expect(url).toBe(`/v1/catalog/artwork/${digest}/98138pb01/0.png`);
  const response = await app.request(`/catalog/artwork/${digest}/98138pb01/0.png`);
  expect(response.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
  expect(response.headers.get("Content-Type")).toBe("image/png");
  expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
});

test("a missing artwork color and a stale digest both return 404", async () => {
  const wrongColor = await app.request(`/catalog/artwork/${digest}/98138pb01/4.png`);
  expect(wrongColor.status).toBe(404);
  const stale = await app.request("/catalog/artwork/old/98138pb01/0.png");
  expect(stale.status).toBe(404);
});
test.each([
  "parts?collections=theme:99",
  "parts?collections=imaginary",
  "parts?footprint_size=2x1",
  "designs?offset=-1",
])("catalog rejects invalid filter %s with 422", async (request) => {
  const response = await app.request(`/catalog/${request}`);
  expect(response.status).toBe(422);
});

test("the last repeated scalar wins and invalid collection items identify their list index", async () => {
  const response = await stub.request(
    "/catalog/parts?limit=210&limit=1&collections=basic&collections=nope",
  );
  expect(response.status).toBe(422);
  expect(await response.json()).toEqual({
    detail: [
      {
        loc: ["query", "collections", 1],
        type: "string_pattern_mismatch",
        input: "nope",
        msg: "String should match pattern '^(basic|printed|theme:[0-9]+)$'",
        ctx: { pattern: "^(basic|printed|theme:[0-9]+)$" },
      },
    ],
  });
});
