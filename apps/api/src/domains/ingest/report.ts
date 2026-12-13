import { Database } from "bun:sqlite";
import paths from "node:path";

export function coverageReport(database: string, revision: string, count: number) {
  using db = new Database(database, { readonly: true });
  const pairs = "pairs JOIN parts USING(part_id) JOIN colors USING(color_id)";
  const status = "json_extract(geometry,'$.geometry_status')";
  function counts(table: string, expression: string) {
    return Object.fromEntries(
      db
        .query<{ label: string; count: number }, []>(
          `SELECT ${expression} label,COUNT(*) count FROM ${table} GROUP BY 1`,
        )
        .all()
        .map((row) => [row.label, row.count]),
    );
  }
  function total(query: string) {
    return db.query<{ count: number }, []>(`SELECT COUNT(*) count FROM ${query}`).get()?.count ?? 0;
  }
  return {
    revision,
    database: paths.resolve(database),
    part_color_pairs: count,
    parts_by_compatibility: counts("parts", "compatibility"),
    pairs_by_compatibility: counts(pairs, "compatibility"),
    unique_parts: total("parts"),
    element_ids: total("element_ids"),
    relationships: total("relationships"),
    observed_years: "Observed set years; not manufacture or retirement dates",
    parts_by_geometry_status: counts("parts", status),
    pairs_by_geometry_status: counts(pairs, status),
    pair_evidence: {
      elements_only: total("pairs WHERE element_evidence=1 AND inventory_evidence=0"),
      inventory_only: total("pairs WHERE inventory_evidence=1 AND element_evidence=0"),
      both: total("pairs WHERE element_evidence=1 AND inventory_evidence=1"),
      unresolved_part_or_color: total(
        "pairs LEFT JOIN parts USING(part_id) LEFT JOIN colors USING(color_id) WHERE parts.part_id IS NULL OR colors.color_id IS NULL",
      ),
    },
  };
}
