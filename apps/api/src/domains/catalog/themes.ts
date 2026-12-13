import { starterEntries } from "./starter";
import type { Database } from "bun:sqlite";
import type { ThemeCatalogEntry, ThemeCatalogResponse } from "@lego-art/shared";
import { catalogSwatches } from "./swatches";
import { hasThemes } from "./collections";
import {
  type CatalogPath,
  basic,
  configuredPath,
  decorated,
  joins,
  revision,
  supported,
  withCatalog,
} from "./database";
import { stubFamilies } from "./memory-repository";
import { familyCounts } from "./parts";

type Theme = Pick<ThemeCatalogEntry, "theme_id" | "name" | "parent_id">;

export function listCatalogThemes(path: CatalogPath = configuredPath()): ThemeCatalogResponse {
  return withCatalog(path, (db) => {
    const version = revision(db);
    const families = db ? familyCounts(db, [basic], []) : stubFamilies(starterEntries);
    return {
      revision: version,
      basic_families: families,
      entries: db && hasThemes(db) ? themeEntries(db) : [],
      color_swatches: catalogSwatches(db),
    };
  });
}

function themeCounts(db: Database) {
  const counts = db
    .query<
      { ancestor_id: number; count: number },
      []
    >(`WITH RECURSIVE ancestors(theme_id,ancestor_id) AS (
      SELECT theme_id,theme_id FROM themes UNION
      SELECT a.theme_id,t.parent_id FROM ancestors a JOIN themes t ON t.theme_id=a.ancestor_id WHERE t.parent_id IS NOT NULL)
      SELECT h.ancestor_id,COUNT(DISTINCT a.part_id || ':' || a.color_id) AS count ${joins}
      JOIN theme_inventory_parts ti ON ti.part_id=a.part_id AND ti.color_id=a.color_id
      JOIN theme_inventories i USING(inventory_id) JOIN theme_sets ts USING(set_num)
      JOIN ancestors h ON h.theme_id=ts.theme_id WHERE ${supported} AND ${decorated} GROUP BY h.ancestor_id`)
    .all();
  return new Map(counts.map((row) => [row.ancestor_id, row.count]));
}
function themeEntries(db: Database) {
  const readyCounts = themeCounts(db);
  const rows = db.query<Theme, []>("SELECT theme_id,name,parent_id FROM themes").all();
  const byId = new Map(rows.map((row) => [row.theme_id, row]));
  const entries = rows.map((row) => {
    const names = [row.name];
    let parent = row.parent_id;
    while (parent !== null) {
      const ancestor = byId.get(parent);
      if (!ancestor || names.length > rows.length) {
        throw new Error("Invalid catalog theme hierarchy");
      }
      names.unshift(ancestor.name);
      parent = ancestor.parent_id;
    }
    return {
      theme_id: row.theme_id,
      name: row.name,
      parent_id: row.parent_id,
      path: names.join(" › "),
      ready_count: readyCounts.get(row.theme_id) ?? 0,
    };
  });
  return entries.toSorted((left, right) => {
    if (left.path === right.path) {
      return left.theme_id - right.theme_id;
    }
    return left.path < right.path ? -1 : 1;
  });
}
