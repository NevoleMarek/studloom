import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import paths from "node:path";
import { gzip } from "node:zlib";
import { promisify } from "node:util";

import { checksum } from "./bulk";
import { type Fixture, failure, workspace } from "./fixture.test-support";
import {
  buildCatalog,
  categoryNameIsTileFamily,
  loadPartCategories,
  loadPartsFilteredByTileCategories,
} from "./ingest";
import { enrichCatalogThemes } from "./themes";
import { refreshCatalogGeometry } from "./refresh";

const compress = promisify(gzip);

test("tile category names select tile parts without including bricks or plates", async () => {
  await using fx = await workspace();
  expect(
    ["Tiles", "Tiles Round and Decorated", "Bricks", "Plates"].map((name) =>
      categoryNameIsTileFamily(name),
    ),
  ).toEqual([true, true, false, false]);
  const parts = await loadPartsFilteredByTileCategories(
    fx.options.partsCsv,
    await loadPartCategories(fx.options.partCategoriesCsv),
  );
  expect([...parts.keys()]).toEqual(["3070b", "98138pb01"]);
});
test("gzip fixture import yields four observed colors in the historical tile view", async () => {
  await using fx = await workspace();
  const partsCsv = paths.join(fx.dir, "parts.csv.gz");
  await Bun.write(partsCsv, await compress(await Bun.file(fx.options.partsCsv).bytes()));
  expect(await buildCatalog({ ...fx.options, partsCsv })).toBe(4);
  using db = new Database(fx.options.outputDb, { readonly: true });
  expect(db.query("SELECT revision FROM catalog_meta").values()).toEqual([["test-rev"]]);
  expect(db.query("SELECT part_id,color_id FROM tile_elements ORDER BY 1,2").values()).toEqual([
    ["3070b", 0],
    ["3070b", 4],
    ["98138pb01", 0],
    ["98138pb01", 4],
  ]);
});
async function buildEvidence(fx: Fixture) {
  const partsCsv = await fx.write(
    "parts",
    'part_num,name,part_cat_id\n3005,"Brick, 1 x 1",1\nprint-old,Historical print,1\nunmapped,Unmapped,1\nunused,No evidence,1\n',
  );
  const count = await buildCatalog({
    ...fx.options,
    partsCsv,
    ldrawDir: fx.library,
    elementsCsv: await fx.write(
      "elements",
      "element_id,part_num,color_id,design_id\nfirst,3005,0\nsecond,3005,0,3005\nfirst,3005,0\nprinted,print-old,4\n",
    ),
    inventoryPartsCsv: await fx.write(
      "inventory_parts",
      "inventory_id,part_num,color_id\n1,3005,0\n2,3005,0\n1,unmapped,4\n2,print-old,4\n",
    ),
    inventoriesCsv: await fx.write("inventories", "id,set_num\n1,old\n2,recent\n"),
    setsCsv: await fx.write("sets", "set_num,year\nold,1965\nrecent,2020\n"),
    partRelationshipsCsv: await fx.write(
      "relationships",
      "rel_type,child_part_num,parent_part_num\nP,print-old,3005\n",
    ),
  });
  return { partsCsv, count };
}
test("inventory and element evidence preserves distinct identities, observed years, print bounds and source provenance", async () => {
  await using fx = await workspace();
  const { partsCsv, count } = await buildEvidence(fx);
  expect(count).toBe(3);
  using db = new Database(fx.options.outputDb, { readonly: true });
  expect(
    db
      .query(
        "SELECT part_id,color_id,element_evidence,inventory_evidence,first_year,last_year FROM pairs ORDER BY 1",
      )
      .values(),
  ).toEqual([
    ["3005", 0, 1, 1, 1965, 2020],
    ["print-old", 4, 1, 1, 2020, 2020],
    ["unmapped", 4, 0, 1, 1965, 1965],
  ]);
  expect(
    db.query("SELECT element_id FROM element_ids WHERE part_id='3005' ORDER BY 1").values(),
  ).toEqual([["first"], ["second"]]);
  expect(
    db
      .query(
        "SELECT json_extract(geometry,'$.geometry_bbox_ldu'),json_extract(geometry,'$.geometry_inherited_from'),compatibility FROM parts WHERE part_id='print-old'",
      )
      .values(),
  ).toEqual([["[20,28,20]", "3005", "unsupported"]]);
  await checkSources(db, partsCsv);
});
async function checkSources(db: Database, partsCsv: string) {
  expect(db.query("SELECT COUNT(*) FROM parts").values()).toEqual([[4]]);
  expect(db.query("SELECT COUNT(*) FROM sources").values()).toEqual([[9]]);
  expect(
    db
      .query(
        "SELECT json_extract(metadata,'$.sha256'),json_extract(metadata,'$.bytes') FROM sources WHERE name=?",
      )
      .values(paths.basename(partsCsv)),
  ).toEqual([[await checksum(partsCsv), Bun.file(partsCsv).size]]);
  expect(
    db
      .query(
        `SELECT json_extract(metadata,'$.files."parts/3005.dat".author'),json_extract(metadata,'$.files."parts/3005.dat".license') FROM sources WHERE name='ldraw_geometry'`,
      )
      .values()[0]
      ?.join(" "),
  ).toContain("James Jessiman");
}

async function themeSetup(fx: Fixture) {
  await buildCatalog(fx.options);
  const original = await checksum(fx.options.outputDb);
  const files = {
    themesCsv: await fx.write("themes", "id,name,parent_id\n1,Root,\n2,Child,1\n"),
    setsCsv: await fx.write("sets", "set_num,theme_id\na,2\nb,123\n"),
    inventoriesCsv: await fx.write("inventories", "id,set_num,version\n1,a,1\n2,a,2\n3,b,1\n"),
    inventoryPartsCsv: await fx.write(
      "inventory_parts",
      "inventory_id,part_num,color_id\n1,3070b,0\n1,3070b,0\n2,3070b,4\n2,3070b,7\n3,3070b,0\n",
    ),
  };
  const opts = {
    ...files,
    sourceDb: fx.options.outputDb,
    outputDb: paths.join(fx.dir, "enriched.db"),
    revision: "revision2",
  };
  return { opts, original };
}
test("theme enrichment preserves the source, filters unobserved pairs and rejects cyclic or mismatched evidence atomically", async () => {
  await using fx = await workspace();
  const { opts, original } = await themeSetup(fx);
  await enrichCatalogThemes(opts);
  using db = new Database(opts.outputDb, { readonly: true });
  expect(db.query("SELECT * FROM theme_inventory_parts ORDER BY 1").values()).toEqual([
    [1, "3070b", 0],
    [2, "3070b", 4],
  ]);
  expect(db.query("SELECT revision FROM catalog_meta").values()).toEqual([["revision2"]]);
  expect(
    db
      .query(
        "SELECT json_extract(metadata,'$.sha256') FROM sources WHERE name='theme_base_catalog'",
      )
      .values(),
  ).toEqual([[original]]);
});
test("mismatched snapshots and cyclic themes preserve the original database", async () => {
  await using fx = await workspace();
  const { opts, original } = await themeSetup(fx);
  const failed = paths.join(fx.dir, "failed.db");
  const snapshotManifest = paths.join(fx.dir, "snapshot.json");
  await Bun.write(snapshotManifest, JSON.stringify({ files: { "themes.csv": { sha256: "bad" } } }));
  expect(
    await failure(enrichCatalogThemes({ ...opts, outputDb: failed, snapshotManifest })),
  ).toContain("checksum mismatch");
  await Bun.write(opts.themesCsv, "id,name,parent_id\n1,Root,2\n2,Child,1\n");
  expect(await failure(enrichCatalogThemes({ ...opts, outputDb: failed }))).toContain("cycle");
  expect(await Bun.file(failed).exists()).toBe(false);
  expect(await checksum(opts.sourceDb)).toBe(original);
});
test("geometry refresh promotes a verified official part in a new revision and rejects changed colors", async () => {
  await using fx = await workspace();
  await buildGeometry(fx);
  const original = await checksum(fx.options.outputDb);
  const opts = {
    sourceDb: fx.options.outputDb,
    outputDb: paths.join(fx.dir, "refreshed.db"),
    revision: "geometry2",
    ldrawDir: fx.library,
    colorsCsv: fx.options.colorsCsv,
  };
  await refreshCatalogGeometry(opts);
  using db = new Database(opts.outputDb, { readonly: true });
  expect(db.query("SELECT part_id,compatibility FROM parts ORDER BY 1").values()).toEqual([
    ["3005", "supported"],
    ["unused", "review"],
  ]);
  expect(db.query("SELECT revision FROM catalog_meta").values()).toEqual([["geometry2"]]);
  expect(await checksum(opts.sourceDb)).toBe(original);
  await checkRefreshGuards(fx, opts);
});
async function checkRefreshGuards(fx: Fixture, opts: Parameters<typeof refreshCatalogGeometry>[0]) {
  expect(await failure(refreshCatalogGeometry(opts))).toContain("already exists");
  const colorsCsv = await fx.write("colors", "id,name,rgb\n1,Red,FFFFFF\n");
  const outputDb = paths.join(fx.dir, "bad.db");
  expect(await failure(refreshCatalogGeometry({ ...opts, outputDb, colorsCsv }))).toContain(
    "Colors must match",
  );
}

async function buildGeometry(fx: Fixture) {
  const partsCsv = await fx.write(
    "parts",
    "part_num,name,part_cat_id\n3005,Brick,1\nunused,Unknown,1\n",
  );
  await buildCatalog({ ...fx.options, partsCsv });
}
