import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { blackPhoto, part } from "@api/domains/generation/generation-test-fixtures";
import { workspace } from "@api/domains/ingest/fixture.test-support";
import { catalogSchema } from "@api/domains/ingest/schema";
import {
  type MosaicServer,
  createdMosaic,
  postPng,
  select,
  serveMosaics,
  wantedList,
} from "./http.test-support";

function writePalette(path: string, entries: ReturnType<typeof part>[]) {
  using db = new Database(path, { create: true });
  db.run(catalogSchema);
  db.run("INSERT INTO catalog_meta VALUES(1,'boundary-test')");
  const insertPart = db.query(
    "INSERT OR IGNORE INTO parts VALUES(?,?,9,'Tiles',?,'supported',?,8)",
  );
  const insertColor = db.query("INSERT OR IGNORE INTO colors VALUES(?,?,?,NULL)");
  const insertPair = db.query("INSERT INTO pairs(part_id,color_id,element_evidence) VALUES(?,?,1)");
  db.transaction(() => {
    for (const entry of entries) {
      if (!entry.dimensions_studs) {
        throw new Error("Palette fixture needs stud dimensions");
      }
      const [width, height] = entry.dimensions_studs;
      insertPart.run(entry.part_id, entry.part_name, JSON.stringify(entry), width * height);
      insertColor.run(entry.color_id, entry.color_name, entry.rgb);
      insertPair.run(entry.part_id, entry.color_id);
    }
  })();
}
const mosaics = "/v1/mosaics";
const maximumBoard = `${mosaics}?baseplate_size=48&width=144&height=144`;

async function uploadBlack(server: MosaicServer, url: string) {
  const response = await server.request(url, postPng(await blackPhoto()));
  return createdMosaic(response);
}

test("a 300-entry SQLite palette selects all 300 explicitly and generates with 299 after excluding the first", async () => {
  await using fixture = await workspace();
  const entries = Array.from({ length: 300 }, (unused, index) => part(`p${index}`, [1, 1]));
  writePalette(fixture.options.outputDb, entries);
  await using server = serveMosaics(fixture.options.outputDb);
  const explicit = await select(server, { allowed: entries.map((entry) => `${entry.part_id}:0`) });
  expect(explicit.entry_count).toBe(300);
  const token = await select(server, { all_supported: true, excluded: ["p0:0"] });
  expect(token.entry_count).toBe(299);
  const mosaic = await uploadBlack(
    server,
    `${mosaics}?width=32&height=32&selection_id=${token.id}`,
  );
  expect(mosaic.placements[0]?.p).toBe("p1");
});

test("a nine-baseplate upload assigns an owner to all 20736 studs and exports the full black tile quantity", async () => {
  await using server = serveMosaics(null);
  const mosaic = await uploadBlack(
    server,
    `${maximumBoard}&allowed=3070b:0&max_copies_per_part=20736`,
  );
  expect(mosaic.baseplate_size).toBe(48);
  expect(mosaic.piece_count).toBe(20_736);
  expect(mosaic.cells).toHaveLength(20_736);
  expect(new Set(mosaic.cells.map((cell) => cell.placement_id)).size).toBe(20_736);
  expect(await wantedList(server, mosaic.id)).toBe(
    "<INVENTORY><ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>3070</ITEMID><COLOR>11</COLOR><MINQTY>20736</MINQTY></ITEM></INVENTORY>",
  );
});

test("nine baseplates require 648 copies of each four-stud-square color and reject a cap of 647", async () => {
  await using fixture = await workspace();
  writePalette(fixture.options.outputDb, [
    part("plate", [4, 4]),
    part("plate", [4, 4], { color_id: 1, rgb: "FFFFFF" }),
  ]);
  await using server = serveMosaics(fixture.options.outputDb);
  const url = `${maximumBoard}&allowed=plate:0&allowed=plate:1&max_copies_per_part=`;
  const mosaic = await uploadBlack(server, `${url}648`);
  const keys = mosaic.placements.map((piece) => `${piece.p}:${piece.c}`);
  expect(keys.toSorted()).toEqual([
    ...Array.from({ length: 648 }, () => "plate:0"),
    ...Array.from({ length: 648 }, () => "plate:1"),
  ]);
  await expectInsufficient(server, `${url}647`);
});

async function expectInsufficient(server: MosaicServer, url: string) {
  const insufficient = await server.request(url, postPng(await blackPhoto()));
  expect(insufficient.status).toBe(422);
  expect(await insufficient.json()).toEqual({
    detail: expect.stringContaining("insufficient coverage capacity"),
  });
}

test("the API accepts 16 million decoded pixels and rejects one additional pixel with 413", async () => {
  await using server = serveMosaics(null);
  const url = `${mosaics}?width=32&height=32&allowed=3070b:0`;
  const atLimit = await Bun.file(new URL("fixtures/4000x4000.png", import.meta.url)).bytes();
  const overLimit = await Bun.file(new URL("fixtures/24961x641.png", import.meta.url)).bytes();
  const ok = await server.request(
    `${url}&crop_x=0&crop_y=0&crop_width=0.008&crop_height=0.008`,
    postPng(Buffer.from(atLimit)),
  );
  expect(ok.status).toBe(201);
  const oversized = await server.request(url, postPng(Buffer.from(overLimit)));
  expect(oversized.status).toBe(413);
  expect(await oversized.json()).toEqual({
    detail: "Image must contain at most 16 million pixels.",
  });
});
