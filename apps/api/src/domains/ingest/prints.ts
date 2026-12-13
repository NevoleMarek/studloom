import type { Database } from "bun:sqlite";
import { type Bounds, GeometryError, LDrawArtwork } from "@api/lib/geometry";
import { REGULAR_PARTS } from "@lego-art/shared";
import { z } from "zod";

const point = z.tuple([z.number(), z.number(), z.number()]);
const descriptorSchema = z.looseObject({
  geometry_status: z.string().optional(),
  geometry_reason: z.string().nullish(),
  geometry_bounds_ldu: z.tuple([point, point]).nullish(),
  geometry_bbox_ldu: point.nullish(),
  placement_compatibility: z.string().optional(),
  placement_reason: z.string().nullish(),
  artwork_reason: z.string().nullish(),
  dimensions_studs: z.tuple([z.number(), z.number()]).nullish(),
  height_ldu: z.number().nullish(),
});
type Descriptor = z.infer<typeof descriptorSchema>;
function assertDescriptor(value: unknown): asserts value is Descriptor {
  descriptorSchema.parse(value);
}

export function readGeometry(json: string) {
  const descriptor: unknown = JSON.parse(json);
  // Existing catalog descriptors retain their original field order across refreshes.
  assertDescriptor(descriptor);
  return descriptor;
}
interface PrintRow {
  child: string;
  parent: string;
  geometry: string;
  own: string;
  base_count: number;
}
interface PrintOptions {
  mapping: Record<string, string>;
  ambiguous: Set<string>;
  supplied: Record<string, string>;
  ldrawDir?: string | undefined;
  transparent: Set<number>;
  parents?: Set<string>;
}
interface PrintContext {
  db: Database;
  options: PrintOptions;
  renderer: LDrawArtwork | null;
}

function printDescriptor(row: PrintRow, own: Descriptor, model?: string) {
  const descriptor = readGeometry(row.geometry);
  const base = REGULAR_PARTS[row.parent];
  if (base !== undefined && Math.max(base.width, base.depth) > 4) {
    descriptor.geometry_status = own.geometry_status ?? "unknown";
    descriptor.geometry_reason = own.geometry_reason ?? null;
  }
  return Object.assign(descriptor, {
    decorated: true,
    geometry_inherited_from: row.parent,
    geometry_mapping_source: "rebrickable-print-relationship",
    ldraw_part_id: model ?? null,
    placement_compatibility: "unsupported",
    placement_reason: "Printed surface artwork is unavailable",
    artwork_reason: "No unambiguous explicit LDraw artwork mapping",
  });
}
function ineligibleReason(row: PrintRow, descriptor: Descriptor, options: PrintOptions) {
  if (row.base_count !== 1) {
    Object.assign(descriptor, {
      geometry_status: "review",
      geometry_reason: "Ambiguous print base relationship",
    });
    return "Ambiguous print base relationship";
  }
  if (descriptor.geometry_status !== "verified") {
    return "Print base geometry is not verified";
  }
  const base = REGULAR_PARTS[row.parent];
  if (base?.top_connection !== "flat" || Math.max(base.width, base.depth) > 4) {
    return "Print base is not a supported flat rectangular tile";
  }
  return options.ambiguous.has(row.child) && !Object.hasOwn(options.supplied, row.child)
    ? "Ambiguous explicit LDraw artwork mappings"
    : null;
}
async function appearancesFor(
  child: string,
  renderer: LDrawArtwork,
  { db, options }: PrintContext,
) {
  const colors = db
    .query<
      { rgb: string; color_id: number },
      [string]
    >(`SELECT DISTINCT rgb,color_id FROM pairs JOIN colors USING(color_id)
    WHERE part_id=? AND length(rgb)=6 AND rgb NOT GLOB '*[^0-9A-Fa-f]*'`)
    .all(child);
  const opaque = colors.filter((color) => !options.transparent.has(color.color_id));
  return Object.fromEntries(
    await Array.fromAsync(
      opaque,
      async (color) => [color.color_id, await renderer.render(color.rgb)] as const,
    ),
  );
}
interface ArtworkModel {
  renderer: LDrawArtwork;
  model: string;
  bounds: Bounds;
  child: string;
}
function isArtworkFailure(error: unknown): error is Error {
  return (
    error instanceof GeometryError ||
    (error instanceof Error && "syscall" in error && "path" in error)
  );
}
async function applyArtwork(descriptor: Descriptor, artwork: ArtworkModel, context: PrintContext) {
  const { renderer, model, bounds, child } = artwork;
  try {
    await renderer.load(model, bounds);
    const appearances = await appearancesFor(child, renderer, context);
    const supported = Object.keys(appearances).length > 0;
    Object.assign(descriptor, {
      artwork_by_color: appearances,
      artwork_reason: null,
      placement_compatibility: supported ? "supported" : "unsupported",
      placement_reason: supported ? null : "No opaque observed color with artwork",
      dimensions_studs: [
        Math.round((bounds[1][0] - bounds[0][0]) / 20),
        Math.round((bounds[1][2] - bounds[0][2]) / 20),
      ],
    });
  } catch (error) {
    if (!isArtworkFailure(error)) {
      throw error;
    }
    descriptor.artwork_reason = error.message;
    descriptor.placement_reason = descriptor.artwork_reason;
  }
}
async function resolveArtwork(
  row: PrintRow,
  { descriptor, own }: { descriptor: Descriptor; own: Descriptor },
  context: PrintContext,
) {
  const { renderer, options } = context;
  const reason = ineligibleReason(row, descriptor, options);
  const model = options.mapping[row.child];
  if (reason !== null) {
    descriptor.artwork_reason = reason;
  } else if (renderer !== null && model !== undefined && model !== "") {
    const bounds = descriptor.geometry_bounds_ldu;
    if (
      bounds === undefined ||
      bounds === null ||
      JSON.stringify(own.geometry_bounds_ldu) !== JSON.stringify(bounds)
    ) {
      descriptor.artwork_reason = "Artwork model envelope differs from print base";
    } else {
      await applyArtwork(descriptor, { renderer, model, bounds, child: row.child }, context);
      updateArea(context.db, row.child, descriptor);
    }
  }
}
function updateArea(db: Database, child: string, descriptor: Descriptor) {
  const [width, depth] = descriptor.dimensions_studs ?? [999, 1];
  db.query("UPDATE parts SET area=?,height=? WHERE part_id=?").run(
    width * depth,
    descriptor.height_ldu ?? 999,
    child,
  );
}
async function updatePrint(row: PrintRow, context: PrintContext) {
  if (context.options.parents !== undefined && !context.options.parents.has(row.parent)) {
    return;
  }
  const own = readGeometry(row.own);
  const descriptor = printDescriptor(row, own, context.options.mapping[row.child]);
  await resolveArtwork(row, { descriptor, own }, context);
  context.db
    .query("UPDATE parts SET geometry=?,compatibility=? WHERE part_id=?")
    .run(JSON.stringify(descriptor), descriptor.placement_compatibility, row.child);
}
export async function refreshPrints(db: Database, options: PrintOptions) {
  const rows = db
    .query<PrintRow, []>(`WITH print_parents AS (
      SELECT child_part_id,parent_part_id,COUNT(*) OVER (PARTITION BY child_part_id) base_count
      FROM relationships WHERE rel_type='P'
    )
    SELECT r.child_part_id child,r.parent_part_id parent,p.geometry,c.geometry own,r.base_count
    FROM print_parents r JOIN parts p ON p.part_id=r.parent_part_id JOIN parts c ON c.part_id=r.child_part_id
    ORDER BY r.child_part_id,r.parent_part_id`)
    .all();
  const renderer =
    options.ldrawDir === undefined || options.ldrawDir === ""
      ? null
      : new LDrawArtwork(options.ldrawDir);
  await Array.fromAsync(rows, async (row) => updatePrint(row, { db, options, renderer }));
}
