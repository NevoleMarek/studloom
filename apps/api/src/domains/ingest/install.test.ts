import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { copyFile, readdir } from "node:fs/promises";
import path from "node:path";
import { installedCatalogPath } from "@api/local-catalog";
import { type Fixture, failure, workspace } from "./fixture.test-support";
import { installCatalog } from "./install-cli";

async function usableSnapshot(fx: Fixture) {
  await copyFile(fx.options.colorsCsv, path.join(fx.dir, "colors.csv"));
  await copyFile(fx.options.partCategoriesCsv, path.join(fx.dir, "part_categories.csv"));
  await fx.write("parts", "part_num,name,part_cat_id\n3005,Brick 1 x 1,1\n");
  await fx.write("elements", "element_id,part_num,color_id,design_id\n42,3005,4,3005\n");
  return { directory: fx.dir, library: fx.library };
}

test("installing a local snapshot activates the imported pairs and a failed replacement preserves them", async () => {
  await using fx = await workspace();
  const directory = path.join(fx.dir, "installed"),
    sources = await usableSnapshot(fx);
  const database = await installCatalog(directory, sources);
  await fx.write("colors", "id,name,rgb\n4,Red,INVALID\n");
  expect(await failure(installCatalog(directory, sources))).toContain(
    "no generation-ready part/color pairs",
  );
  const files = await readdir(directory);
  expect(files.toSorted()).toEqual(["current.json", path.basename(path.dirname(database))]);
  expect(installedCatalogPath(directory)).toBe(database);
  using db = new Database(database, { readonly: true });
  expect(db.query("SELECT part_id,color_id FROM pairs").values()).toEqual([["3005", 4]]);
});
