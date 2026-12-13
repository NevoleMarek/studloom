import { type DesignCatalogResponse, designCatalogEntrySchema } from "@lego-art/shared";
import {
  type Bindings,
  type CatalogPath,
  configuredPath,
  count,
  likePattern,
  revision,
  withCatalog,
} from "./database";
import { type PartRow, geometry } from "./entry";
import { starterEntries } from "./starter";

interface Options {
  ["q"]?: string | undefined;
  unpaired?: boolean | undefined;
  offset?: number | undefined;
  limit?: number | undefined;
}
export function listCatalogDesigns(
  options: Options = {},
  path: CatalogPath = configuredPath(),
): DesignCatalogResponse {
  const query = options.q ?? "";
  const { unpaired = false, offset = 0, limit = 50 } = options;
  return withCatalog(path, (db) => {
    if (!db) {
      return stubDesigns({ query, unpaired, offset, limit });
    }
    const { from, args } = designFilters(query, unpaired);
    const rows = db
      .query<
        PartRow & { observed_color_count: number },
        Bindings
      >(`SELECT p.*, (SELECT COUNT(*) ${pairs}) AS observed_color_count
      ${from} ORDER BY p.part_id LIMIT ? OFFSET ?`)
      .all(...args, limit, offset);
    const entries = rows.map((row) =>
      designCatalogEntrySchema.parse({
        ...geometry(row),
        ...row,
        color_status: row.observed_color_count ? "observed" : "unknown",
      }),
    );
    return {
      revision: revision(db),
      total_designs: count(db, "FROM parts"),
      total: count(db, from, args),
      offset,
      limit,
      entries,
    };
  });
}

const pairs = "FROM pairs a JOIN colors c USING(color_id) WHERE a.part_id=p.part_id";
function designFilters(query: string, unpaired: boolean) {
  const clauses = [];
  const args: Bindings = [];

  if (unpaired) {
    clauses.push(`NOT EXISTS (SELECT 1 ${pairs})`);
  }
  if (query) {
    clauses.push(String.raw`(p.part_id LIKE ? ESCAPE '\' OR p.part_name LIKE ? ESCAPE '\')`);
    args.push(likePattern(query), likePattern(query));
  }
  const from = `FROM parts p${clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : ""}`;
  return { from, args };
}
function stubDesigns({
  query,
  unpaired,
  offset,
  limit,
}: {
  query: string;
  unpaired: boolean;
  offset: number;
  limit: number;
}) {
  const designs = new Map(
    starterEntries.map((value) => [
      value.part_id,
      designCatalogEntrySchema.parse({
        ...value,
        observed_color_count: starterEntries.filter((other) => other.part_id === value.part_id)
          .length,
        color_status: "observed",
      }),
    ]),
  );
  const matches = [...designs.values()].filter(
    (value) =>
      !unpaired &&
      `${value.part_id} ${value.part_name}`.toLowerCase().includes(query.toLowerCase()),
  );
  return {
    revision: revision(null),
    total_designs: designs.size,
    total: matches.length,
    offset,
    limit,
    entries: matches.slice(offset, offset + limit),
  };
}
