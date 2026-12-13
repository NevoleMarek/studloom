import { Database } from "bun:sqlite";
import { beforeAll, expect, test } from "bun:test";
import path from "node:path";
import { type Fixture, workspace } from "./fixture.test-support";

// Bun follows this dependency when selecting tests for the spawned CLI.
beforeAll(async () => {
  await import("./ingest-cli");
});

async function writeMappedCatalog(fixture: Fixture) {
  await fixture.write("part_categories", "id,name\n11,Bricks");
  await fixture.write("colors", "id,name,rgb\n0,Black,05131D\n4,Red,C91A09");
  await fixture.write(
    "parts",
    "part_num,name,part_cat_id\n3005,Brick 1 x 1,11\nalias,Unreviewed brick,11",
  );
  await fixture.write("elements", "element_id,part_num,color_id\na,3005,0\nb,alias,0\nc,alias,4");
  return fixture.write("mapping", "part_id,ldraw_part_id\nalias,3005.dat");
}

test("the CLI measures a CSV-mapped design without approving it and reports the observed pairs beside the database", async () => {
  await using fixture = await workspace();
  const mapping = await writeMappedCatalog(fixture);
  const outputDir = path.join(fixture.dir, "catalogs");
  const output = path.join(outputDir, "selected-parts.sqlite");

  await Bun.$`${process.execPath} --no-env-file ${path.join(import.meta.dir, "ingest-cli.ts")} --csv-dir ${fixture.dir} --ldraw-dir ${fixture.library} --mapping-csv ${mapping} --output-db ${output}`.quiet();

  using db = new Database(output, { readonly: true });
  expect(
    db
      .query(`SELECT part_id, json_extract(geometry,'$.ldraw_part_id'), json_extract(geometry,'$.geometry_status'), compatibility
      FROM parts ORDER BY part_id`)
      .values(),
  ).toEqual([
    ["3005", "3005.dat", "verified", "supported"],
    ["alias", "3005.dat", "verified", "unsupported"],
  ]);
  expect(db.query("SELECT part_id,color_id FROM pairs ORDER BY part_id,color_id").values()).toEqual(
    [
      ["3005", 0],
      ["alias", 0],
      ["alias", 4],
    ],
  );
  const report = await Bun.file(path.join(outputDir, "selected-parts.coverage.json")).json();
  expect(report).toMatchObject({
    unique_parts: 2,
    part_color_pairs: 3,
    parts_by_compatibility: { supported: 1, unsupported: 1 },
    pairs_by_compatibility: { supported: 1, unsupported: 2 },
  });
});
