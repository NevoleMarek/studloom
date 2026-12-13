import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { cp, unlink } from "node:fs/promises";
import paths from "node:path";
import { type Fixture, failure, workspace } from "./fixture.test-support";
import { buildCatalog } from "./ingest";
import { refreshCatalogGeometry } from "./refresh";

const license = "0 !LICENSE Licensed under CC BY 4.0 : see CAreadme.txt\n";
const oldPrint = "3069bpr0165";
async function sourceCatalog(fx: Fixture, printParents = ["3069b"]) {
  const ldrawDir = paths.join(fx.dir, "ldraw");
  await cp(fx.library, ldrawDir, { recursive: true });
  await Bun.write(
    paths.join(ldrawDir, "LDConfig.ldr"),
    "0 !COLOUR Black CODE 0 VALUE #000000 EDGE #333333\n0 !COLOUR Red CODE 4 VALUE #FF0000 EDGE #333333\n",
  );
  const colorsCsv = await fx.write(
    "colors",
    "id,name,rgb,is_trans\n0,White,FFFFFF,f\n1,Transparent,FFFFFF,t\n",
  );
  await buildCatalog({
    ...fx.options,
    ldrawDir,
    colorsCsv,
    partsCsv: await fx.write(
      "parts",
      `part_num,name,part_cat_id\n3069b,Base,9\n${oldPrint},Corner print,9\n2431,Wide base,9\nwidePrint,Wide print,9`,
    ),
    elementsCsv: await fx.write(
      "elements",
      `element_id,part_num,color_id\na,${oldPrint},0\nb,widePrint,0\nc,widePrint,1`,
    ),
    partRelationshipsCsv: await fx.write(
      "relationships",
      [
        "rel_type,child_part_num,parent_part_num",
        ...printParents.map((parent) => `P,${oldPrint},${parent}`),
        "P,widePrint,2431",
      ].join("\n"),
    ),
  });
  return {
    sourceDb: fx.options.outputDb,
    outputDb: paths.join(fx.dir, "expanded.sqlite"),
    revision: "geometry3",
    ldrawDir,
    colorsCsv,
  };
}
function originalAsset(path: string) {
  using db = new Database(path);
  const row = db
    .query<{ geometry: string; art: string | null }, [string]>(
      "SELECT geometry, json_extract(geometry,'$.artwork_by_color.0.image_sha256') art FROM parts WHERE part_id=?",
    )
    .get(oldPrint);
  if (!row || row.art === null || row.art === "") {
    throw new Error("Fixture lacks verified original artwork");
  }
  // Historical catalogs may use whitespace when serializing the same geometry JSON.
  const text = JSON.stringify(JSON.parse(row.geometry), null, 2);
  db.query("UPDATE parts SET geometry=? WHERE part_id=?").run(text, oldPrint);
  return text;
}
async function addWideModel(dir: string) {
  const parts = paths.join(dir, "parts");
  await Bun.write(
    paths.join(parts, "2431.dat"),
    `0 Synthetic 1 x 4 tile\n${license}4 16 -10 0 -40 10 0 -40 10 0 40 -10 0 40\n4 16 -10 8 -40 -10 8 40 10 8 40 10 8 -40\n`,
  );
  await Bun.write(
    paths.join(parts, "wide-print.dat"),
    `0 Synthetic wide print\n0 Author: Test Author\n${license}0 !KEYWORDS Rebrickable widePrint\n1 16 0 0 0 1 0 0 0 1 0 0 0 1 2431.dat\n4 4 -10 0 -40 0 0 -40 0 0 0 -10 0 0\n`,
  );
}
test("a print stays unsupported when its second recorded parent is absent from the catalog", async () => {
  await using fx = await workspace();
  const { sourceDb } = await sourceCatalog(fx, ["3069b", "missing-parent"]);
  using db = new Database(sourceDb, { readonly: true });
  expect(
    db
      .query(
        "SELECT compatibility,json_extract(geometry,'$.artwork_reason') FROM parts WHERE part_id=?",
      )
      .values(oldPrint),
  ).toEqual([["unsupported", "Ambiguous print base relationship"]]);
});
test("geometry refresh preserves original serialized artwork while rendering a newly verified print only for observed opaque colors", async () => {
  await using fx = await workspace();
  const options = await sourceCatalog(fx);
  const original = originalAsset(options.sourceDb);
  await addWideModel(options.ldrawDir);
  await refreshCatalogGeometry(options);
  using db = new Database(options.outputDb, { readonly: true });
  expect(
    db
      .query("SELECT geometry=? AS original_bytes FROM parts WHERE part_id=?")
      .values(original, oldPrint),
  ).toEqual([[1]]);
  expect(
    db
      .query(
        `SELECT compatibility,json_extract(geometry,'$.dimensions_studs'),json_extract(geometry,'$.ldraw_part_id'),json_extract(geometry,'$.artwork_by_color.0.sample_height'),json_type(geometry,'$.artwork_by_color.1') FROM parts WHERE part_id='widePrint'`,
      )
      .values(),
  ).toEqual([["supported", "[1,4]", "wide-print.dat", 16, null]]);
});

test("a failed printed-color query aborts geometry refresh before publishing a catalog", async () => {
  await using fx = await workspace();
  const options = await sourceCatalog(fx);
  await addWideModel(options.ldrawDir);
  {
    using source = new Database(options.sourceDb);
    source.run("ALTER TABLE colors RENAME COLUMN rgb TO missing_rgb");
  }
  expect(await failure(refreshCatalogGeometry(options))).toContain("no such column: rgb");
  expect(await Bun.file(options.outputDb).exists()).toBe(false);
});

test("a missing LDraw color file leaves the printed part searchable and unsupported", async () => {
  await using fx = await workspace();
  const options = await sourceCatalog(fx);
  await addWideModel(options.ldrawDir);
  await unlink(paths.join(options.ldrawDir, "LDConfig.ldr"));
  await refreshCatalogGeometry(options);
  using db = new Database(options.outputDb, { readonly: true });
  expect(db.query("SELECT compatibility FROM parts WHERE part_id='widePrint'").values()).toEqual([
    ["unsupported"],
  ]);
});
