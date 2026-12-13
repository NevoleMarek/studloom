import { Database, type SQLQueryBindings } from "bun:sqlite";
import { PALETTE_REVISION } from "@lego-art/shared";
import { decorated, joins, supported } from "@api/lib/catalog-readiness";
import { getCatalogConfig } from "./config";

export { artwork, decorated, joins, ready, supported } from "@api/lib/catalog-readiness";

export type Bindings = SQLQueryBindings[];
export type CatalogPath = string | null | undefined;

export function configuredPath() {
  return getCatalogConfig().LEGO_ART_CATALOG_DB;
}

export function withCatalog<T>(path: CatalogPath, read: (db: Database | null) => T): T {
  if (path === undefined || path === null || path === "") {
    return read(null);
  }
  using database = new Database(path, { readonly: true });
  return database.transaction(() => read(database))();
}

export function revision(db: Database | null) {
  if (!db) {
    return `starter-v1:${PALETTE_REVISION}`;
  }
  const row = db
    .query<{ revision: string }, []>("SELECT revision FROM catalog_meta WHERE id=1")
    .get();
  if (!row) {
    throw new Error("Missing catalog revision");
  }
  return `${row.revision}:${PALETTE_REVISION}`;
}

export function count(db: Database, sql: string, args: Bindings = []) {
  return (
    db.query<{ count: number }, Bindings>(`SELECT COUNT(*) AS count ${sql}`).get(...args)?.count ??
    0
  );
}

export function likePattern(query: string) {
  return `%${query.replaceAll(/[\\%_]/gu, String.raw`\$&`)}%`;
}

export const select = `SELECT p.*,c.*,a.first_year,a.last_year,a.element_evidence,a.inventory_evidence,
  (SELECT json_group_array(element_id) FROM (SELECT element_id FROM element_ids e
    WHERE e.part_id=p.part_id AND e.color_id=c.color_id ORDER BY element_id)) AS element_ids
  ${joins}`;
export const basic = `${supported} AND NOT (${decorated})`;
export const family = "json_extract(p.geometry,'$.brick_family')";
