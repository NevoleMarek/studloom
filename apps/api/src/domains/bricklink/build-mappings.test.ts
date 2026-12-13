import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { buildMappings, formatMappings } from "./build-mappings";

const ccFour = "CC BY 4.0";
interface FixturePart {
  id: string;
  model: string;
  hints?: string;
  license?: string;
  geometry?: Record<string, unknown>;
}
async function createModels(library: string, catalog: string, parts: FixturePart[]) {
  using database = new Database(catalog, { create: true });
  database.run(
    "CREATE TABLE catalog_meta(revision TEXT); INSERT INTO catalog_meta VALUES ('fixture'); CREATE TABLE parts(part_id TEXT,geometry TEXT,compatibility TEXT)",
  );
  const insert = database.query("INSERT INTO parts VALUES (?,?,'supported')");
  for (const part of parts) {
    insert.run(
      part.id,
      JSON.stringify({ decorated: true, ldraw_part_id: part.model, ...part.geometry }),
    );
    const content = `0 Author: Fixture Author\n0 !LICENSE Licensed under ${part.license ?? ccFour} : see CAreadme.txt\n0 !KEYWORDS ${part.hints ?? ""}\n`;
    await Bun.write(path.join(library, "parts", part.model), content);
  }
}
async function fixture(parts: FixturePart[], bricklinkColors: (number | null | boolean)[] = []) {
  const library = await mkdtemp(path.join(os.tmpdir(), "bricklink-"));
  const catalog = path.join(library, "catalog.sqlite");
  const colorCrosswalk = path.join(library, "colors.json");
  await mkdir(path.join(library, "parts"));
  await createModels(library, catalog, parts);
  await Bun.write(
    colorCrosswalk,
    JSON.stringify({
      generatedAt: "fixture",
      licence: ccFour,
      creditText: "credit",
      source: { crosswalk: {} },
      colours: bricklinkColors.map((bricklinkId) => ({
        rebrickableId: bricklinkId === null ? 9 : 0,
        bricklinkId,
        name: "Black",
        bricklinkName: "Black",
      })),
    }),
  );
  return {
    library,
    catalog,
    colorCrosswalk,
    version: "fixture",
    [Symbol.asyncDispose]: async () => rm(library, { recursive: true, force: true }),
  };
}

const keywordModels = [
  {
    id: "rb-print",
    model: "print.dat",
    hints: "REbrickable rb-print, Bricklink bl-a, BrickLink bl-b",
  },
  {
    id: "same-number",
    model: "same.dat",
    hints: "BrickLink same-number, Rebrickable somebody-else",
  },
  {
    id: "short-print",
    model: "short.dat",
    hints: "Rebrickable short-print, BrickLink 2431pb004",
  },
  {
    id: "short-suffix",
    model: "short-suffix.dat",
    hints: "Rebrickable short-suffix, BrickLink 2431pb366R",
  },
  {
    id: "valid-unpadded",
    model: "unpadded.dat",
    hints: "Rebrickable valid-unpadded, BrickLink 3070pb144",
  },
  {
    id: "valid-suffix",
    model: "suffix.dat",
    hints: "Rebrickable valid-suffix, BrickLink 3069pb0461R",
  },
];

test("the builder retains ambiguity and valid suffixes, and quarantines shortened print hints without guessing", async () => {
  await using files = await fixture(keywordModels, [11, 99, null]);
  const result = await buildMappings(files);
  expect(result.parts).toEqual({
    "rb-print": ["bl-a", "bl-b"],
    "valid-unpadded": ["3070pb144"],
    "valid-suffix": ["3069pb0461R"],
  });
  expect(Object.keys(result.unmapped_parts).toSorted()).toEqual([
    "same-number",
    "short-print",
    "short-suffix",
  ]);
  expect(result.colors).toEqual({ "0": [11, 99] });
  expect(result.provenance.parts["short-print"]).toMatchObject({
    source_bricklink_ids: ["2431pb004"],
    catalog_validation: { status: "unresolved-short-2431-id" },
  });
  expect(result.provenance.parts["valid-unpadded"]).toMatchObject({
    catalog_validation: { status: "not-independently-checked" },
  });
  const printBytes = await Bun.file(path.join(files.library, "parts", "print.dat")).bytes();
  expect(result.provenance.parts["rb-print"]).toMatchObject({
    sha256: new Bun.CryptoHasher("sha256").update(printBytes).digest("hex"),
  });
  expect(formatMappings(await buildMappings(files))).toBe(formatMappings(result));
});

test.each([
  { id: "2431pr0075", model: "2431p03.dat", hint: "2431pb366", canonical: "2431pb0366" },
  { id: "2431pr0081", model: "2431p05.dat", hint: "2431pb415", canonical: "2431pb0415" },
  { id: "2431pr0104", model: "2431pzc.dat", hint: "2431pb490", canonical: "2431pb0490" },
  { id: "2431pr9998", model: "2431pt3.dat", hint: "2431pb502", canonical: "2431pb0502" },
  { id: "2431pr0133", model: "2431pzn.dat", hint: "2431pb537", canonical: "2431pb0537" },
  { id: "2431pr0142", model: "2431px0.dat", hint: "2431pb593", canonical: "2431pb0593" },
])("reviewed $id replaces $hint with $canonical", async ({ id, model, hint, canonical }) => {
  await using files = await fixture([{ id, model, hints: `Rebrickable ${id}, BrickLink ${hint}` }]);
  const result = await buildMappings(files);
  expect(result.parts[id]).toEqual([canonical]);
  expect(result.provenance.parts[id]).toMatchObject({
    source_bricklink_ids: [hint],
    catalog_validation: {
      status: "reviewed",
      review: {
        path: `parts/${model}`,
        url: `https://www.bricklink.com/v2/catalog/catalogitem.page?P=${canonical}`,
      },
    },
  });
});

async function buildFailure(files: Parameters<typeof buildMappings>[0]) {
  try {
    await buildMappings(files);
    return null;
  } catch (error) {
    return String(error);
  }
}
test.each([
  ["2431pb999", "identity changed since the BrickLink review"],
  ["bl-a / bl-c", "Unreviewed BrickLink keyword syntax"],
])("unreviewed keyword %s rejects the build", async (hint, message) => {
  await using files = await fixture([
    { id: "2431pr0075", model: "2431p03.dat", hints: `Rebrickable 2431pr0075, BrickLink ${hint}` },
  ]);
  expect(await buildFailure(files)).toContain(message);
});

const shape = {
  id: "87580",
  model: "87580.dat",
  geometry: { decorated: false, dimensions_studs: [2, 2], height_ldu: 8, top_connection: "stud" },
};
test("dual-licensed jumper retains its reviewed identity under CC BY 4.0", async () => {
  await using files = await fixture([{ ...shape, license: "CC BY 2.0 and CC BY 4.0" }]);
  const result = await buildMappings(files);
  expect(result.parts).toEqual({ "87580": ["87580"] });
  expect(result.provenance.parts["87580"]).toMatchObject({ license: ccFour });
});
test("CC BY 2.0 alone rejects the LDraw file", async () => {
  await using files = await fixture([{ ...shape, license: "CC BY 2.0" }]);
  expect(await buildFailure(files)).toContain("Unreviewed LDraw license: parts/87580.dat");
});
test("changed shape geometry invalidates its reviewed identity", async () => {
  await using files = await fixture([
    { ...shape, geometry: { ...shape.geometry, height_ldu: 24 } },
  ]);
  expect(await buildFailure(files)).toContain(
    "Solid geometry changed since the BrickLink review: 87580",
  );
});
test.each([0, -1, true])("invalid marketplace color ID %p rejects the crosswalk", async (id) => {
  await using files = await fixture([], [id]);
  expect(await buildFailure(files)).toContain("Invalid BrickLink color ID: 0");
});
