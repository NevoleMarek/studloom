import type { Database } from "bun:sqlite";
import {
  LDrawGeometry,
  REGULAR_PARTS,
  SHAPE_PARTS,
  brickFamily,
  classifyGeometry,
  discoverKeywordMappings,
} from "@api/lib/geometry";
import type { TileCatalogEntry } from "@lego-art/shared";
import { type CsvRow, csvRows, field, integer } from "./bulk";
import type { BuildOptions } from "./ingest";
import { loadPartCategories } from "./categories";

const registry = { ...REGULAR_PARTS, ...SHAPE_PARTS };
async function suppliedMappings(path?: string) {
  const rows: [string, string][] = [];
  if (path !== undefined) {
    for await (const row of csvRows(path)) {
      rows.push([field(row, "part_id"), field(row, "ldraw_part_id")]);
    }
  }
  return Object.fromEntries(rows);
}
export async function geometryInputs(options: BuildOptions) {
  const supplied = await suppliedMappings(options.mappingCsv);
  const geometry = options.ldrawDir === undefined ? null : new LDrawGeometry(options.ldrawDir);
  const [keywords, ambiguous] =
    options.ldrawDir === undefined
      ? ([{}, new Set<string>()] as const)
      : await discoverKeywordMappings(options.ldrawDir);
  const mapping = {
    ...keywords,
    ...Object.fromEntries(Object.entries(registry).map(([id, part]) => [id, part.ldraw_id])),
    ...supplied,
  };
  const sources = mappingSources(keywords, supplied);
  return { geometry, mapping, ambiguous, supplied, sources };
}
function mappingSources(keywords: Record<string, string>, supplied: Record<string, string>) {
  const sources = new Map<string, string>();
  for (const id of Object.keys(keywords)) {
    sources.set(id, "ldraw-rebrickable-keyword");
  }
  for (const id of Object.keys(registry)) {
    sources.set(id, "explicit-registry");
  }
  for (const id of Object.keys(supplied)) {
    sources.set(id, "mapping-csv");
  }
  return sources;
}
type GeometryInputs = Awaited<ReturnType<typeof geometryInputs>>;
async function describe(row: CsvRow, inputs: GeometryInputs) {
  const id = field(row, "part_num");
  const source = inputs.sources.get(id) ?? null;
  const descriptor: Partial<TileCatalogEntry> = {
    ...(await classifyGeometry(id, inputs.geometry, inputs.mapping)),
    brick_family: brickFamily(id, integer(field(row, "part_cat_id"))),
    geometry_mapping_source: source,
  };
  if (inputs.ambiguous.has(id) && !Object.hasOwn(inputs.mapping, id)) {
    Object.assign(descriptor, {
      geometry_status: "review",
      geometry_reason: "Ambiguous explicit LDraw keyword mappings",
    });
  }
  if (/flexible|hose|string|rubber belt|chain/iu.test(field(row, "name"))) {
    Object.assign(descriptor, {
      geometry_status: "review",
      geometry_reason: "Flexible/articulated geometry needs configuration review",
      placement_compatibility: "review",
    });
  }
  if (source === "ldraw-rebrickable-keyword") {
    Object.assign(descriptor, {
      geometry_status: "review",
      geometry_reason:
        "LDraw keyword cross-reference needs identity verification; may describe an assembly component or outdated catalog identity",
    });
  }
  return descriptor;
}
export async function importParts(db: Database, options: BuildOptions, inputs: GeometryInputs) {
  const categories = await loadPartCategories(options.partCategoriesCsv);
  for await (const row of csvRows(options.partsCsv)) {
    const id = field(row, "part_num");
    const category = integer(field(row, "part_cat_id"));
    const descriptor = await describe(row, inputs);
    const regular = registry[id];
    db.query("INSERT INTO parts VALUES(?,?,?,?,?,?,?,?)").run(
      id,
      field(row, "name"),
      category,
      categories.get(category) ?? "Unknown",
      JSON.stringify(descriptor),
      descriptor.placement_compatibility ?? "review",
      regular ? regular.width * regular.depth : 999,
      descriptor.height_ldu ?? 999,
    );
  }
}
