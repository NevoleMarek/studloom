import type { Database } from "bun:sqlite";
import { artwork, basic, decorated, supported } from "./database";
import { CatalogQueryError } from "./errors";

export type Collections = readonly string[] | null | undefined;

export function hasThemes(db: Database) {
  return Boolean(
    db.query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='themes'").get(),
  );
}
export function collectionFilter(db: Database | null, collections: Collections) {
  if (!collections) {
    return { clause: "1", args: [] };
  }
  const clauses = [
    ...(collections.includes("basic") ? [basic] : []),
    ...(collections.includes("printed") ? [artwork] : []),
  ];
  const args = [
    ...new Set(
      collections.filter((key) => key.startsWith("theme:")).map((key) => Number(key.slice(6))),
    ),
  ];
  if (args.length > 0) {
    clauses.push(themeFilter(db, args));
  }
  return { clause: clauses.length > 0 ? `(${clauses.join(" OR ")})` : "0", args };
}

function themeFilter(db: Database | null, args: number[]) {
  if (!db || !hasThemes(db)) {
    throw new CatalogQueryError(
      "Theme collections are unavailable in this catalog. Choose another collection.",
    );
  }
  const placeholders = args.map(() => "?").join(",");
  const matches = db
    .query<{ count: number }, number[]>(
      `SELECT COUNT(*) AS count FROM themes WHERE theme_id IN (${placeholders})`,
    )
    .get(...args);
  if (matches?.count !== args.length) {
    throw new CatalogQueryError(
      "Unknown theme collection. Reload the catalog and choose an existing theme.",
    );
  }
  return `(${supported} AND ${decorated} AND EXISTS (WITH RECURSIVE selected(theme_id) AS (
      SELECT theme_id FROM themes WHERE theme_id IN (${placeholders}) UNION
      SELECT t.theme_id FROM themes t JOIN selected s ON t.parent_id=s.theme_id)
      SELECT 1 FROM theme_inventory_parts ti JOIN theme_inventories i USING(inventory_id)
      JOIN theme_sets ts USING(set_num) JOIN selected s ON s.theme_id=ts.theme_id
      WHERE ti.part_id=p.part_id AND ti.color_id=c.color_id))`;
}
