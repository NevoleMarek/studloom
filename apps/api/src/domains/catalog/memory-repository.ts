import type { TileCatalogEntry } from "@lego-art/shared";
import type { Collections } from "./collections";
import { revision } from "./database";
import { familiesWithCounts } from "./families";
import type { PartOptions } from "./parts";
import { starterEntries } from "./starter";

export function matchesCollection(value: TileCatalogEntry, collections: Collections) {
  return (
    !collections ||
    (collections.includes("basic") &&
      !value.decorated &&
      value.placement_compatibility === "supported") ||
    (collections.includes("printed") && Boolean(value.artwork))
  );
}

export function stubFamilies(entries: TileCatalogEntry[]) {
  const counts = new Map<string, number>();
  for (const value of entries) {
    if (value.brick_family && value.placement_compatibility === "supported") {
      counts.set(value.brick_family, (counts.get(value.brick_family) ?? 0) + 1);
    }
  }
  return familiesWithCounts(counts);
}

function sizeFacets(entries: TileCatalogEntry[]) {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    const key = entry.dimensions_studs?.join("x");
    if (key !== undefined && entry.placement_compatibility === "supported") {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return [...counts]
    .toSorted(([left], [right]) => left.localeCompare(right))
    .map(([key, ready_count]) => ({ key, ready_count }));
}

export function stubParts(options: PartOptions) {
  const query = options.q ?? "";
  const { offset = 0, limit = 50, include_facets = true } = options;
  const matches = starterEntries.filter(
    (value) =>
      matchesCollection(value, options.collections) &&
      (options.tiles_only !== true || value.category_name?.includes("Tile") === true) &&
      (options.decorated !== true || value.decorated) &&
      (options.compatibility === undefined ||
        options.compatibility === value.placement_compatibility) &&
      (options.category_id === undefined || options.category_id === value.category_id) &&
      `${value.part_id} ${value.part_name} ${value.color_name}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const family = matches.filter(
    (value) => !options.brick_family || value.brick_family === options.brick_family,
  );
  const entries = family.filter(
    (value) =>
      options.footprint_size === undefined ||
      value.dimensions_studs?.join("x") === options.footprint_size,
  );
  return {
    revision: revision(null),
    total: entries.length,
    offset,
    limit,
    entries: entries.slice(offset, offset + limit),
    families: include_facets ? stubFamilies(matches) : [],
    sizes: include_facets ? sizeFacets(family) : [],
  };
}
