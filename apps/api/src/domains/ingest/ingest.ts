import type { Database } from "bun:sqlite";
import paths from "node:path";
import { csvRows, field, integer, loadManifest, sourceMetadata, transparent } from "./bulk";
import { source, writeDatabase } from "./database";
import { observations } from "./observations";
import { geometryInputs, importParts } from "./parts";
import { refreshPrints } from "./prints";
import { catalogSchema, tileView } from "./schema";
import { importThemes } from "./themes";

export interface BuildOptions {
  partCategoriesCsv: string;
  partsCsv: string;
  colorsCsv: string;
  elementsCsv: string;
  outputDb: string;
  revision: string;
  inventoryPartsCsv?: string | undefined;
  inventoriesCsv?: string | undefined;
  setsCsv?: string | undefined;
  themesCsv?: string | undefined;
  partRelationshipsCsv?: string | undefined;
  ldrawDir?: string | undefined;
  mappingCsv?: string | undefined;
  snapshotManifest?: string | undefined;
}
export {
  categoryNameIsTileFamily,
  loadPartCategories,
  loadPartsFilteredByTileCategories,
} from "./categories";
async function importMetadata(db: Database, options: BuildOptions) {
  const manifest = await loadManifest(options.snapshotManifest);
  const importedAt = new Date().toISOString();
  const files = [
    options.partCategoriesCsv,
    options.partsCsv,
    options.colorsCsv,
    options.elementsCsv,
    options.inventoryPartsCsv,
    options.inventoriesCsv,
    options.setsCsv,
    options.partRelationshipsCsv,
    options.mappingCsv,
  ];
  await Promise.all(
    files.map(async (path) => {
      if (path !== undefined) {
        source(db, paths.basename(path), {
          ...(await sourceMetadata(path, manifest)),
          imported_at: importedAt,
        });
      }
    }),
  );
}
async function importColors(db: Database, path: string) {
  const colors = new Set<number>();
  for await (const row of csvRows(path)) {
    const id = integer(field(row, "id"));
    const raw =
      row.LDraw_ColorID === "" ? row.ldraw_color_id : (row.LDraw_ColorID ?? row.ldraw_color_id);
    if (transparent(row)) {
      colors.add(id);
    }
    db.query("INSERT INTO colors VALUES(?,?,?,?)").run(
      id,
      field(row, "name"),
      (row.rgb ?? "").replace(/^#+/u, "").toUpperCase(),
      raw !== undefined && /^\d+$/u.test(raw) ? integer(raw) : null,
    );
  }
  return colors;
}
async function themeMembership(db: Database, options: BuildOptions) {
  const { themesCsv, setsCsv, inventoriesCsv, inventoryPartsCsv, snapshotManifest } = options;
  if (themesCsv === undefined) {
    return;
  }
  if (setsCsv === undefined || inventoriesCsv === undefined || inventoryPartsCsv === undefined) {
    throw new Error("Theme import requires sets, inventories and inventory_parts CSVs");
  }
  await importThemes(db, {
    themesCsv,
    setsCsv,
    inventoriesCsv,
    inventoryPartsCsv,
    snapshotManifest,
  });
}
async function populate(db: Database, options: BuildOptions) {
  const inputs = await geometryInputs(options);
  await importParts(db, options, inputs);
  const colors = await importColors(db, options.colorsCsv);
  await observations(db, options);
  await refreshPrints(db, { ...inputs, ldrawDir: options.ldrawDir, transparent: colors });
  await themeMembership(db, options);
  if (inputs.geometry) {
    source(db, "ldraw_geometry", {
      files: inputs.geometry.sources,
      specification: "https://www.ldraw.org/article/218.html",
      orientation: "LDraw upright; yaw 0,90,180,270; no height cap",
    });
  }
}
export async function buildCatalog(options: BuildOptions): Promise<number> {
  return writeDatabase({ target: options.outputDb }, async (db) => {
    db.run(catalogSchema);
    db.query("INSERT INTO catalog_meta VALUES(1,?)").run(options.revision);
    await importMetadata(db, options);
    await populate(db, options);
    db.run(tileView);
    return (
      db
        .query<{ total: number }, []>(
          "SELECT COUNT(*) total FROM pairs JOIN parts USING(part_id) JOIN colors USING(color_id)",
        )
        .get()?.total ?? 0
    );
  });
}
