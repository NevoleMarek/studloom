import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import {
  type MosaicResponse,
  brickLinkExportSchema,
  mosaicResponseSchema,
  mosaicSelectionResponseSchema,
  partCatalogResponseSchema,
} from "@lego-art/shared";
import { photo } from "@api/domains/generation/generation-test-fixtures";
import { workspace } from "@api/domains/ingest/fixture.test-support";
import { buildCatalog } from "@api/domains/ingest/ingest";
import { createApp } from "@api/main";

async function selectCatalog(app: ReturnType<typeof createApp>) {
  const parts = await app.request("/v1/catalog/parts?compatibility=supported");
  expect(partCatalogResponseSchema.parse(await parts.json())).toMatchObject({
    total: 2,
    entries: [
      { part_id: "11212", color_id: 0, rgb: "08852B" },
      { part_id: "11212", color_id: 2, rgb: "00852B", dimensions_studs: [3, 3] },
    ],
  });
  const selection = await app.request("/v1/mosaics/selections", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ all_supported: true }),
  });
  expect(selection.status).toBe(201);
  const token = mosaicSelectionResponseSchema.parse(await selection.json());
  expect(token.entry_count).toBe(2);
  return token.id;
}

async function generate(app: ReturnType<typeof createApp>, token: string) {
  const response = await app.request(`/v1/mosaics?width=48&height=48&selection_id=${token}`, {
    method: "POST",
    headers: { "Content-Type": "image/png" },
    body: new Uint8Array(await photo(1, 1, ["00852B"]).png().toBuffer()),
  });
  expect(response.status).toBe(201);
  return mosaicResponseSchema.parse(await response.json());
}
const partKey = "p";

test("a 48×48 photo matching the collection’s Green swatch uses 256 green 3×3 plates and their BrickLink IDs", async () => {
  await using fixture = await workspace();
  await buildCatalog({
    ...fixture.options,
    ldrawDir: fixture.library,
    partsCsv: await fixture.write("parts", "part_num,name,part_cat_id\n11212,Plate 3 x 3,14\n"),
    colorsCsv: await fixture.write(
      "colors",
      "id,name,rgb,is_trans\n0,Comparison swatch,08852B,f\n2,Green,237841,f\n",
    ),
    elementsCsv: await fixture.write(
      "elements",
      "element_id,part_num,color_id\ncomparison,11212,0\ngreen-element,11212,2\n",
    ),
  });
  using stored = new Database(fixture.options.outputDb, { readonly: true });
  expect(stored.query("SELECT rgb FROM colors WHERE color_id=2").get()).toEqual({ rgb: "237841" });
  const app = createApp({ version: "test", log: () => {}, catalogPath: fixture.options.outputDb });
  const token = await selectCatalog(app);
  const mosaic = await generate(app, token);
  expectGreenPlateLayout(mosaic);
  const report = await app.request(`/v1/mosaics/${mosaic.id}/bricklink`);
  expect(brickLinkExportSchema.parse(await report.json()).items).toEqual([
    { part_id: "11212", color_id: 6, quantity: 256 },
  ]);
});

function expectGreenPlateLayout(mosaic: MosaicResponse) {
  expect(mosaic.color_swatches?.[2]).toBe("00852B");
  expect(mosaic.piece_count).toBe(256);
  expect(mosaic.placements[0]).toMatchObject({ [partKey]: "11212", width: 3, height: 3 });
  expect(mosaic.cells).toHaveLength(48 * 48);
  expect(new Set(mosaic.cells.map((cell) => [cell.p, cell.c].join(":")))).toEqual(
    new Set(["11212:2"]),
  );
  expect(mosaic.catalog_entries).toMatchObject([
    { part_id: "11212", color_id: 2, element_ids: ["green-element"], rgb: "00852B" },
  ]);
}
