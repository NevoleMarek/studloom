import { starterEntries } from "./starter";
import type { TileCatalogEntry, TileCatalogResponse } from "@lego-art/shared";
import { type Collections, collectionFilter } from "./collections";
import {
  type Bindings,
  type CatalogPath,
  configuredPath,
  revision,
  select,
  supported,
  withCatalog,
} from "./database";
import { type EntryRow, appearance, entry, geometry } from "./entry";
import { matchesCollection } from "./memory-repository";

export function getCatalogRevision(path: CatalogPath = configuredPath()) {
  return withCatalog(path, revision);
}
export function getTileCatalog(path: CatalogPath = configuredPath()): TileCatalogResponse {
  return withCatalog(path, (db) => ({
    revision: revision(db),
    entries: db
      ? db
          .query<EntryRow, []>(`${select} ORDER BY p.part_id,c.color_id`)
          .all()
          .map((row) => entry(row))
      : [...starterEntries],
  }));
}

function entryKey(value: TileCatalogEntry) {
  return `${value.part_id}:${value.color_id}`;
}
function keyBindings(key: string) {
  const split = key.lastIndexOf(":");
  return [key.slice(0, split), Number(key.slice(split + 1))];
}

export function getCatalogEntries(
  keys: ReadonlySet<string>,
  path: CatalogPath = configuredPath(),
): TileCatalogEntry[] {
  return withCatalog(path, (db) => {
    if (!db) {
      return starterEntries.filter((value) => keys.has(entryKey(value)));
    }
    const sorted = [...keys].toSorted();
    const result: TileCatalogEntry[] = [];
    for (let start = 0; start < sorted.length; start += 400) {
      const chunk = sorted.slice(start, start + 400);
      const sql = `${select} WHERE (a.part_id,a.color_id) IN (VALUES ${chunk.map(() => "(?,?)").join(",")})`;
      const rows = db
        .query<EntryRow, Bindings>(sql)
        .all(...chunk.flatMap((key) => keyBindings(key)));
      result.push(...rows.map((row) => entry(row)));
    }
    return result;
  });
}
export function getSupportedCatalogEntries(
  excluded: ReadonlySet<string>,
  collections?: Collections,
  path: CatalogPath = configuredPath(),
): TileCatalogEntry[] {
  return withCatalog(path, (db) => {
    const { clause, args } = collectionFilter(db, collections);
    const rows = db
      ? db
          .query<EntryRow, Bindings>(
            `${select} WHERE ${supported} AND ${clause} ORDER BY p.part_id,c.color_id`,
          )
          .all(...args)
          .map((row) => entry(row))
      : starterEntries.filter((value) => matchesCollection(value, collections));
    return rows.filter(
      (value) => value.placement_compatibility === "supported" && !excluded.has(entryKey(value)),
    );
  });
}
export function getCatalogArtwork(
  { digest, part, color }: { digest: string; part: string; color: number },
  path: CatalogPath = configuredPath(),
) {
  return withCatalog(path, (db) => {
    const row = db
      ?.query<{ geometry: string }, [string]>("SELECT geometry FROM parts WHERE part_id=?")
      .get(part);
    if (!row) {
      return null;
    }
    const face = appearance(geometry(row), color);
    if (!face || face.image_sha256 !== digest || typeof face.image_url !== "string") {
      return null;
    }
    return Buffer.from(face.image_url.slice(face.image_url.indexOf(",") + 1), "base64");
  });
}
