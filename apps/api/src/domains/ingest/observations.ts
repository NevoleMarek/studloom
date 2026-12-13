import type { Database } from "bun:sqlite";
import { csvRows, field, integer } from "./bulk";
import type { BuildOptions } from "./ingest";

export async function observations(db: Database, options: BuildOptions) {
  if (options.partRelationshipsCsv !== undefined) {
    for await (const row of csvRows(options.partRelationshipsCsv)) {
      db.query("INSERT OR IGNORE INTO relationships VALUES(?,?,?)").run(
        field(row, "rel_type"),
        field(row, "child_part_num"),
        field(row, "parent_part_num"),
      );
    }
  }
  for await (const row of csvRows(options.elementsCsv)) {
    const part = field(row, "part_num");
    const color = integer(field(row, "color_id"));
    db.query(
      "INSERT INTO pairs(part_id,color_id,element_evidence) VALUES(?,?,1) ON CONFLICT(part_id,color_id) DO UPDATE SET element_evidence=1",
    ).run(part, color);
    if (row.element_id !== undefined && row.element_id !== "") {
      db.query("INSERT OR IGNORE INTO element_ids VALUES(?,?,?)").run(part, color, row.element_id);
    }
  }
  await inventoryObservations(db, options);
}
async function inventoryObservations(db: Database, options: BuildOptions) {
  if (options.setsCsv !== undefined) {
    for await (const row of csvRows(options.setsCsv)) {
      db.query("INSERT OR REPLACE INTO set_years VALUES(?,?)").run(
        field(row, "set_num"),
        integer(field(row, "year")),
      );
    }
  }
  if (options.inventoriesCsv !== undefined) {
    for await (const row of csvRows(options.inventoriesCsv)) {
      db.query(
        "INSERT OR REPLACE INTO inventory_years VALUES(?,(SELECT year FROM set_years WHERE set_num=?))",
      ).run(integer(field(row, "id")), field(row, "set_num"));
    }
  }
  if (options.inventoryPartsCsv !== undefined) {
    for await (const row of csvRows(options.inventoryPartsCsv)) {
      const year =
        db
          .query<{ year: number | null }, [number]>(
            "SELECT year FROM inventory_years WHERE inventory_id=?",
          )
          .get(integer(field(row, "inventory_id")))?.year ?? null;
      db.query(`INSERT INTO pairs(part_id,color_id,inventory_evidence,first_year,last_year) VALUES(?,?,1,?,?)
        ON CONFLICT(part_id,color_id) DO UPDATE SET inventory_evidence=1,
        first_year=coalesce(min(first_year,excluded.first_year),first_year,excluded.first_year),
        last_year=coalesce(max(last_year,excluded.last_year),last_year,excluded.last_year)`).run(
        field(row, "part_num"),
        integer(field(row, "color_id")),
        year,
        year,
      );
    }
  }
}
