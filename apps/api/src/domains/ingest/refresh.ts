import type { Database } from "bun:sqlite";
import path from "node:path";
import {
  LDrawGeometry,
  SHAPE_PARTS,
  brickFamily,
  classifyGeometry,
  discoverKeywordMappings,
} from "@api/lib/geometry";
import { REGULAR_PARTS, type RegularPart } from "@lego-art/shared";
import { z } from "zod";
import { checksum, csvRows, field, integer, transparent } from "./bulk";
import { type CopyOptions, copyCatalog, source } from "./database";
import { readGeometry, refreshPrints } from "./prints";

interface RefreshOptions extends CopyOptions {
  ldrawDir: string;
  colorsCsv: string;
}
interface PartRow {
  part_id: string;
  geometry: string;
  category_id: number;
}
interface RefreshContext {
  db: Database;
  geometry: LDrawGeometry;
  changed: Set<string>;
}
const metadataSchema = z.looseObject({ sha256: z.string() });
const provenanceSchema = z.looseObject({ files: z.record(z.string(), metadataSchema) });

async function assertColorSource(db: Database, colorsCsv: string) {
  const colors = db
    .query<{ metadata: string }, [string]>("SELECT metadata FROM sources WHERE name=?")
    .get(path.basename(colorsCsv));
  if (
    colors === null ||
    metadataSchema.parse(JSON.parse(colors.metadata)).sha256 !== (await checksum(colorsCsv))
  ) {
    throw new Error("Colors must match the source catalog snapshot");
  }
}
async function transparentColors(colorsCsv: string) {
  const colors = new Set<number>();
  for await (const row of csvRows(colorsCsv)) {
    if (transparent(row)) {
      colors.add(integer(field(row, "id")));
    }
  }
  return colors;
}

function refreshEnvelope(descriptor: ReturnType<typeof readGeometry>) {
  if (
    descriptor.geometry_status === "verified" ||
    descriptor.geometry_status === "exceeds-envelope"
  ) {
    const box = descriptor.geometry_bbox_ldu;
    if (box === null || box === undefined) {
      throw new Error("Verified geometry lacks bounds");
    }
    const fits = box[0] <= 80.000001 && box[2] <= 80.000001;
    return {
      ...descriptor,
      geometry_status: fits ? "verified" : "exceeds-envelope",
      geometry_reason: fits ? null : "Horizontal envelope exceeds 80 x 80 LDU",
    };
  }
  return descriptor;
}
async function refreshRegistered(
  context: RefreshContext,
  row: PartRow,
  { regular, previous }: { regular: RegularPart; previous: ReturnType<typeof readGeometry> },
) {
  const { db, geometry, changed } = context;
  const descriptor = {
    ...(await classifyGeometry(row.part_id, geometry, {})),
    geometry_mapping_source: "explicit-registry",
  };
  if (
    previous.placement_compatibility !== "supported" &&
    REGULAR_PARTS[row.part_id] !== undefined &&
    Math.max(regular.width, regular.depth) <= 4
  ) {
    changed.add(row.part_id);
  }
  db.query("UPDATE parts SET compatibility=?,area=?,height=? WHERE part_id=?").run(
    descriptor.placement_compatibility ?? "review",
    regular.width * regular.depth,
    descriptor.height_ldu ?? 999,
    row.part_id,
  );
  return descriptor;
}

async function refreshParts(context: RefreshContext) {
  const rows = context.db
    .query<PartRow, []>("SELECT part_id,geometry,category_id FROM parts")
    .all();
  await Array.fromAsync(rows, async (row) => {
    const previous = readGeometry(row.geometry);
    const regular = REGULAR_PARTS[row.part_id] ?? SHAPE_PARTS[row.part_id];
    const descriptor =
      regular === undefined
        ? refreshEnvelope(previous)
        : await refreshRegistered(context, row, { regular, previous });
    const next = { ...descriptor, brick_family: brickFamily(row.part_id, row.category_id) };
    // An unchanged entry keeps the original SQLite text, including legacy JSON spacing.
    if (JSON.stringify(next) !== JSON.stringify(previous)) {
      context.db
        .query("UPDATE parts SET geometry=? WHERE part_id=?")
        .run(JSON.stringify(next), row.part_id);
    }
  });
}
async function refreshChildren(
  { db, geometry, changed }: RefreshContext,
  mapping: Record<string, string>,
) {
  const rows = db
    .query<{ child: string; parent: string }, []>(
      "SELECT child_part_id child,parent_part_id parent FROM relationships WHERE rel_type='P'",
    )
    .all();
  await Array.fromAsync(rows, async ({ child, parent }) => {
    if (changed.has(parent)) {
      db.query("UPDATE parts SET geometry=? WHERE part_id=?").run(
        JSON.stringify(await classifyGeometry(child, geometry, mapping)),
        child,
      );
    }
  });
}
function recordProvenance({ db, geometry }: RefreshContext) {
  const raw = db
    .query<{ metadata: string }, []>("SELECT metadata FROM sources WHERE name='ldraw_geometry'")
    .get();
  const provenance = provenanceSchema.parse(
    raw === null ? { files: {} } : JSON.parse(raw.metadata),
  );
  for (const [name, metadata] of Object.entries(geometry.sources)) {
    const previous = provenance.files[name];
    if (previous !== undefined && previous.sha256 !== metadata.sha256) {
      throw new Error("LDraw library must match the source catalog snapshot");
    }
    provenance.files[name] = { ...metadata };
  }
  source(db, "ldraw_geometry", provenance);
}
async function recordContracts(db: Database) {
  const geometryFiles = [
    "ldraw",
    "ldraw-source",
    "ldraw-transform",
    "shape-contracts",
    "classify",
    "families",
    "keyword-mappings",
    "artwork",
    "raster",
  ];
  const files = [
    ...geometryFiles.map((name) => path.join(import.meta.dir, "../../lib/geometry", `${name}.ts`)),
    path.join(import.meta.dir, "../../../../../packages/shared/src/regular-parts.ts"),
  ];
  const hashes = await Promise.all(
    files.map(async (filename) => [path.basename(filename), await checksum(filename)] as const),
  );
  source(db, "placement_contracts", {
    regular_part_ids: Object.keys(REGULAR_PARTS).toSorted(),
    shaped_part_ids: Object.keys(SHAPE_PARTS).toSorted(),
    coverage: "reserved-envelope",
    files: Object.fromEntries(hashes),
  });
}
export async function refreshCatalogGeometry(options: RefreshOptions) {
  await copyCatalog(
    options,
    { operation: "Geometry refresh", provenance: "geometry_base_catalog" },
    async (db) => {
      await assertColorSource(db, options.colorsCsv);
      const context = {
        db,
        geometry: new LDrawGeometry(options.ldrawDir),
        changed: new Set<string>(),
      };
      const [mapping, ambiguous] = await discoverKeywordMappings(options.ldrawDir);
      await refreshParts(context);
      await refreshChildren(context, mapping);
      await refreshPrints(db, {
        mapping,
        ambiguous,
        supplied: {},
        ldrawDir: options.ldrawDir,
        transparent: await transparentColors(options.colorsCsv),
        parents: context.changed,
      });
      recordProvenance(context);
      await recordContracts(db);
      return { maximum_horizontal_envelope_ldu: 80, reviewed_narrow_envelope_ldu: [40, 240] };
    },
  );
}
