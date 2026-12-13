import type { Database } from "bun:sqlite";

export const joins = "FROM pairs a JOIN parts p USING(part_id) JOIN colors c USING(color_id)";
export const decorated = "COALESCE(json_extract(p.geometry,'$.decorated'),0)=1";
export const artwork = "json_type(p.geometry,'$.artwork_by_color.' || c.color_id)='object'";
export const ready = `COALESCE(length(c.rgb)=6 AND c.rgb NOT GLOB '*[^0-9A-Fa-f]*',0)
  AND (NOT (${decorated}) OR COALESCE(${artwork},0))`;
export const supported = `p.compatibility='supported' AND ${ready}`;

export function hasReadyCatalogPair(db: Database) {
  return db.query(`SELECT 1 ${joins} WHERE ${supported} LIMIT 1`).get() !== null;
}
