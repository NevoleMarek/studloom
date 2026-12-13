import type { Database } from "bun:sqlite";
import paths from "node:path";
import { csvRows, field, integer, loadManifest, sourceMetadata } from "./bulk";
import { type CopyOptions, copyCatalog, source } from "./database";
import { themeSchema } from "./schema";

export interface ThemeFiles {
  themesCsv: string;
  setsCsv: string;
  inventoriesCsv: string;
  inventoryPartsCsv: string;
  snapshotManifest?: string | undefined;
}
type ThemeMap = Map<number, { name: string; parent: number | null }>;
async function themeMap(path: string) {
  const themes: ThemeMap = new Map();
  for await (const row of csvRows(path)) {
    const id = integer(field(row, "id"));
    const name = field(row, "name");
    const parent =
      row.parent_id === undefined || row.parent_id === "" ? null : integer(row.parent_id);
    if (id < 0 || !name || (parent !== null && parent < 0)) {
      throw new Error("Invalid theme");
    }
    themes.set(id, { name, parent });
  }
  return themes;
}
function validateAncestry(themes: ThemeMap, id: number) {
  const seen = new Set<number>();
  let cursor: number | null = id;
  while (cursor !== null) {
    if (seen.has(cursor)) {
      throw new Error("Theme hierarchy contains a cycle");
    }
    seen.add(cursor);
    const theme = themes.get(cursor);
    if (!theme) {
      throw new Error(`Unknown parent theme ${cursor}`);
    }
    cursor = theme.parent;
  }
}
async function importSets(db: Database, files: ThemeFiles, themes: ThemeMap) {
  for (const [id, theme] of themes) {
    db.query("INSERT INTO themes VALUES(?,?,?)").run(id, theme.name, theme.parent);
  }
  for await (const row of csvRows(files.setsCsv)) {
    if (row.theme_id !== undefined && row.theme_id !== "" && themes.has(integer(row.theme_id))) {
      db.query("INSERT INTO theme_sets VALUES(?,?)").run(
        field(row, "set_num"),
        integer(row.theme_id),
      );
    }
  }
}
async function importInventories(db: Database, files: ThemeFiles) {
  for await (const row of csvRows(files.inventoriesCsv)) {
    const set = field(row, "set_num");
    db.query(
      "INSERT INTO theme_inventories SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM theme_sets WHERE set_num=?)",
    ).run(integer(field(row, "id")), set, integer(field(row, "version")), set);
  }
  for await (const row of csvRows(files.inventoryPartsCsv)) {
    const inv = integer(field(row, "inventory_id"));
    const part = field(row, "part_num");
    const color = integer(field(row, "color_id"));
    db.query(
      "INSERT OR IGNORE INTO theme_inventory_parts SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM theme_inventories WHERE inventory_id=?) AND EXISTS (SELECT 1 FROM pairs WHERE part_id=? AND color_id=?)",
    ).run(inv, part, color, inv, part, color);
  }
}
async function themeProvenance(files: ThemeFiles) {
  const manifest = await loadManifest(files.snapshotManifest);
  const inputs = [files.themesCsv, files.setsCsv, files.inventoriesCsv, files.inventoryPartsCsv];
  const entries = await Promise.all(
    inputs.map(async (path) => {
      const name = paths.basename(path);
      return [
        name,
        {
          ...(await sourceMetadata(path, manifest)),
          url: `https://cdn.rebrickable.com/media/downloads/${name.replace(/\.gz$/u, "")}.gz`,
        },
      ] as const;
    }),
  );
  return {
    imported_at: new Date().toISOString(),
    files: Object.fromEntries(entries),
    evidence:
      "Exact inventory part/color, inventory set, set theme; all inventory versions and spare rows establish observed use, not ownership or availability",
  };
}
export async function importThemes(db: Database, files: ThemeFiles) {
  const themes = await themeMap(files.themesCsv);
  for (const id of themes.keys()) {
    validateAncestry(themes, id);
  }
  db.run(themeSchema);
  await importSets(db, files, themes);
  await importInventories(db, files);
  source(db, "theme_membership", await themeProvenance(files));
}
export async function enrichCatalogThemes(options: ThemeFiles & CopyOptions) {
  await copyCatalog(
    options,
    { operation: "Theme enrichment", provenance: "theme_base_catalog" },
    async (db) => {
      await importThemes(db, options);
      return {};
    },
  );
}
