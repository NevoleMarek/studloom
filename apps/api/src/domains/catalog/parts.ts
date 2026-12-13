import type { Database } from "bun:sqlite";
import type { BrickFamilyCount, FootprintSizeCount, PartCatalogResponse } from "@lego-art/shared";
import { type Collections, collectionFilter } from "./collections";
import {
  type Bindings,
  type CatalogPath,
  artwork,
  configuredPath,
  count,
  decorated,
  family,
  joins,
  likePattern,
  ready,
  revision,
  select,
  supported,
  withCatalog,
} from "./database";
import { type EntryRow, entry } from "./entry";
import { familiesWithCounts } from "./families";
import { stubParts } from "./memory-repository";

export interface PartOptions {
  ["q"]?: string | undefined;
  compatibility?: "supported" | "unsupported" | "review" | undefined;
  category_id?: number | undefined;
  brick_family?: BrickFamilyCount["key"] | undefined;
  footprint_size?: string | undefined;
  include_facets?: boolean | undefined;
  offset?: number | undefined;
  limit?: number | undefined;
  tiles_only?: boolean | undefined;
  decorated?: boolean | undefined;
  collections?: Collections;
}
const axes =
  "json_extract(p.geometry,'$.dimensions_studs[0]'),json_extract(p.geometry,'$.dimensions_studs[1]')";
const width = `min(${axes})`;
const depth = `max(${axes})`;

export function familyCounts(db: Database, clauses: string[], args: Bindings) {
  const rows = db
    .query<{ key: string; count: number }, Bindings>(
      `SELECT ${family} AS key, COUNT(*) AS count ${joins} WHERE ${clauses.join(" AND ")} GROUP BY ${family}`,
    )
    .all(...args);
  return familiesWithCounts(new Map(rows.map((row) => [row.key, row.count])));
}

function sizeCounts(db: Database, clauses: string[], args: Bindings) {
  return db
    .query<
      FootprintSizeCount,
      Bindings
    >(`SELECT (${width} || 'x' || ${depth}) AS key, COUNT(*) AS ready_count
    ${joins} WHERE ${clauses.join(" AND ")} AND ${width} BETWEEN 1 AND 4
      AND (${depth} BETWEEN 1 AND 4 OR (${width}<=2 AND ${depth} BETWEEN 5 AND 12))
    GROUP BY ${width},${depth} ORDER BY ${width},${depth}`)
    .all(...args);
}

const compatibilityFilters = {
  supported,
  unsupported: `(p.compatibility='unsupported' OR (p.compatibility='supported' AND NOT (${ready})))`,
  review: "p.compatibility='review'",
};
function partFilters(options: PartOptions, collection: ReturnType<typeof collectionFilter>) {
  const clauses = [
    collection.clause,
    ...(options.compatibility === undefined ? [] : [compatibilityFilters[options.compatibility]]),
    ...(options.decorated === true ? [decorated] : []),
    ...(options.tiles_only === true ? ["lower(p.category_name) LIKE '%tile%'"] : []),
  ];
  const args: Bindings = [...collection.args];
  if (options.q !== undefined && options.q !== "") {
    const pattern = likePattern(options.q);
    clauses.push(
      String.raw`(p.part_id LIKE ? ESCAPE '\' OR p.part_name LIKE ? ESCAPE '\' OR c.color_name LIKE ? ESCAPE '\')`,
    );
    args.push(pattern, pattern, pattern);
  }
  if (options.category_id !== undefined) {
    clauses.push("p.category_id=?");
    args.push(options.category_id);
  }
  return { clauses, args };
}

function facets(db: Database, options: PartOptions, filters: ReturnType<typeof partFilters>) {
  const { clauses, args } = filters;
  const enabled = options.include_facets !== false;
  const families = enabled ? familyCounts(db, [...clauses, supported], args) : [];
  if (options.brick_family !== undefined) {
    clauses.push(`${family}=?`);
    args.push(options.brick_family);
  }
  return { families, sizes: enabled ? sizeCounts(db, [...clauses, supported], args) : [] };
}

function partPage(
  db: Database,
  options: PartOptions,
  collection: ReturnType<typeof collectionFilter>,
) {
  const { offset = 0, limit = 50 } = options;
  const filters = partFilters(options, collection);
  const counts = facets(db, options, filters);
  if (options.footprint_size !== undefined) {
    filters.clauses.push(`(${width} || 'x' || ${depth})=?`);
    filters.args.push(options.footprint_size);
  }
  const where = ` WHERE ${filters.clauses.join(" AND ")}`;
  const rows = db
    .query<EntryRow, Bindings>(`${select}${where} ORDER BY CASE WHEN ${artwork} THEN 0 ELSE 1 END,
    p.area,p.height,p.part_id,c.color_id LIMIT ? OFFSET ?`)
    .all(...filters.args, limit, offset);
  return {
    ...counts,
    revision: revision(db),
    total: count(db, joins + where, filters.args),
    offset,
    limit,
    entries: rows.map((row) => entry(row)),
  };
}

export function listCatalogParts(
  options: PartOptions = {},
  path: CatalogPath = configuredPath(),
): PartCatalogResponse {
  return withCatalog(path, (db) => {
    const collection = collectionFilter(db, options.collections);
    return db ? partPage(db, options, collection) : stubParts(options);
  });
}
