import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { cp } from "node:fs/promises";
import path from "node:path";
import { type MosaicResponse, partCatalogResponseSchema } from "@lego-art/shared";
import { photo } from "@api/domains/generation/generation-test-fixtures";
import { type Fixture, workspace } from "@api/domains/ingest/fixture.test-support";
import { buildCatalog } from "@api/domains/ingest/ingest";
import {
  type MosaicServer,
  createdMosaic,
  postJson,
  postPng,
  select,
  serveMosaics,
  wantedList,
} from "./http.test-support";

async function importCornerPrint(fixture: Fixture) {
  const library = path.join(fixture.dir, "ldraw");
  await cp(fixture.library, library, { recursive: true });
  await Bun.write(
    path.join(library, "LDConfig.ldr"),
    "0 !COLOUR Black CODE 0 VALUE #000000 EDGE #333333\n0 !COLOUR White CODE 15 VALUE #FFFFFF EDGE #333333\n",
  );
  await buildCatalog({
    ...fixture.options,
    ldrawDir: library,
    partCategoriesCsv: await fixture.write("part_categories", "id,name\n15,Tiles\n"),
    partsCsv: await fixture.write(
      "parts",
      "part_num,name,part_cat_id\n3069b,Tile 1 x 2,15\n3069bpr0165,Official corner print,15\n",
    ),
    colorsCsv: await fixture.write(
      "colors",
      "id,name,rgb,is_trans\n0,Black,000000,f\n15,White,FFFFFF,f\n2,Green,196C36,f\n",
    ),
    elementsCsv: await fixture.write(
      "elements",
      "element_id,part_num,color_id\nsolid,3069b,0\nprinted,3069bpr0165,15\n",
    ),
    partRelationshipsCsv: await fixture.write(
      "part_relationships",
      "rel_type,child_part_num,parent_part_num\nP,3069bpr0165,3069b\n",
    ),
  });
}

const mosaics = "/v1/mosaics";
function storedPrint(catalog: string) {
  using db = new Database(catalog, { readonly: true });
  const face = db
    .query<{ samples: string; png: string }, []>(
      `SELECT json_extract(geometry,'$.artwork_by_color.15.samples') AS samples,
      json_extract(geometry,'$.artwork_by_color.15.image_url') AS png
      FROM parts WHERE part_id='3069bpr0165'`,
    )
    .get();
  if (!face) {
    throw new Error("Missing printed fixture");
  }
  return face;
}
async function halfPrintedPhoto(server: MosaicServer, catalog: string) {
  const parts = await server.request("/v1/catalog/parts?compatibility=supported");
  const page = partCatalogResponseSchema.parse(await parts.json());
  const face = page.entries.find((entry) => entry.part_id === "3069bpr0165")?.artwork;
  if (!face || face.sample_width !== 8 || face.sample_height !== 4) {
    throw new Error("Expected the 8×4 sample face for the imported corner print");
  }
  // The stored print was rendered on the imported white base. Its samples must still match that PNG.
  expect(JSON.stringify(face.samples)).toBe(storedPrint(catalog).samples);
  const samples = Array.from({ length: 128 * 128 }, (unused, index) => {
    const column = index % 128;
    const row = Math.floor(index / 128);
    const sample = face.samples[(row % 4) * 8 + (column % 8)];
    if (sample === undefined) {
      throw new Error("Corner print sample is missing");
    }
    return column < 64 ? "000000" : sample;
  });
  return photo(128, 128, samples).png().toBuffer();
}
async function generatePrintedBoard(catalog: string) {
  await using server = serveMosaics(catalog, "https://old.example/assets");
  const image = await halfPrintedPhoto(server, catalog);
  const token = await select(server, { allowed: ["3069b:0", "3069bpr0165:15"] });
  const response = await server.request(
    `${mosaics}?width=32&height=32&baseplate_color_id=2&selection_id=${token.id}`,
    postPng(image),
  );
  const original = await createdMosaic(response);
  expect(original).toMatchObject({
    piece_count: 512,
    baseplate_rgb: "196C36",
    color_swatches: { 2: "196C36", 15: "F4F4F4" },
  });
  expect(original.asset_base_url).toBe("https://old.example/assets");
  return original;
}

test("reopening an official printed build on a fresh server restores artwork at the current origin and both exact marketplace quantities", async () => {
  await using fixture = await workspace();
  await importCornerPrint(fixture);
  const original = await generatePrintedBoard(fixture.options.outputDb);
  await using server = serveMosaics(fixture.options.outputDb, "https://current.example/assets");
  const restored = await restoreOnColdServer(server, original);
  const metadata = await server.request("/v1/catalog/themes");
  expect(await metadata.json()).toMatchObject({
    color_swatches: { 2: "196C36", 15: "F4F4F4", 71: "A0A5A9" },
  });
  expect(restored.asset_base_url).toBe("https://current.example/assets");
  await expectArtwork(server, restored, fixture.options.outputDb);
  expect(await wantedList(server, restored.id)).toBe(
    "<INVENTORY>" +
      "<ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>3069</ITEMID><COLOR>11</COLOR><MINQTY>256</MINQTY></ITEM>" +
      "<ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>3069pb0461R</ITEMID><COLOR>1</COLOR><MINQTY>256</MINQTY></ITEM>" +
      "</INVENTORY>",
  );
});

async function restoreOnColdServer(server: MosaicServer, original: MosaicResponse) {
  const expired = await server.request(`${mosaics}/${original.id}`);
  expect(expired.status).toBe(404);
  const { width, height, baseplate_size, baseplate_color_id, fill_strategy, placements } = original;
  const response = await server.request(
    `${mosaics}/restore`,
    postJson({ width, height, baseplate_size, baseplate_color_id, fill_strategy, placements }),
  );
  const restored = await createdMosaic(response);
  expect(restored.id).not.toBe(original.id);
  expect(restored.placements).toEqual(original.placements);
  expect(restored.cells).toEqual(original.cells);
  return restored;
}

async function expectArtwork(server: MosaicServer, restored: MosaicResponse, catalog: string) {
  const face = restored.catalog_entries.find((entry) => entry.part_id === "3069bpr0165")?.artwork;
  if (!face) {
    throw new Error("Restored catalog entry is missing its corner print");
  }
  const artwork = await server.request(face.image_url);
  expect(artwork.status).toBe(200);
  expect(artwork.headers.get("content-type")).toBe("image/png");
  const stored = storedPrint(catalog);
  expect(JSON.stringify(face.samples)).toBe(stored.samples);
  expect(
    `data:image/png;base64,${Buffer.from(await artwork.arrayBuffer()).toString("base64")}`,
  ).toBe(stored.png);
}
