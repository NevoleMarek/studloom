import { z } from "zod";
import {
  collectionKeySchema,
  colorSwatchesSchema,
  supportedFootprint,
  tileCatalogEntrySchema,
} from "./catalog";

export const MAX_BASEPLATE_SIDE = 144;
const side = z.int().min(1).max(MAX_BASEPLATE_SIDE);
const baseplateSize = z.literal([32, 48]);
export const fillStrategySchema = z.enum(["balanced", "fewer_pieces", "fewer_1x1_tiles"]);
export const pieceTypeMaskSchema = z
  .strictObject({
    width: side,
    height: side,
    cells: z
      .string()
      .max(MAX_BASEPLATE_SIDE ** 2)
      .regex(/^[0123]+$/u),
  })
  .refine(
    (mask) => mask.cells.length === mask.width * mask.height,
    "Mask cells must contain exactly width × height values.",
  );

const fraction = z
  .union([
    z.number(),
    z.boolean().transform(Number),
    z
      .string()
      .trim()
      .regex(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/iu)
      .transform(Number),
  ])
  .pipe(z.number().min(0).max(1));
const extent = fraction.refine((value) => value > 0);
export const mosaicCropSchema = z
  .object({
    x: fraction,
    y: fraction,
    width: extent,
    height: extent,
  })
  .refine(
    (crop) => crop.x + crop.width <= 1 + 1e-9 && crop.y + crop.height <= 1 + 1e-9,
    "Crop must stay inside the source image.",
  );

export const mosaicCellSchema = z.object({ p: z.string(), c: z.int(), placement_id: z.string() });
const placementFields = {
  id: z.string(),
  p: z.string(),
  c: z.int(),
  x: z.int().nonnegative(),
  y: z.int().nonnegative(),
  width: z.int().min(1).max(12),
  height: z.int().min(1).max(12),
  rotation: z.literal([0, 90, 180, 270]),
  z: z.literal(0).default(0),
  height_ldu: z.number().positive(),
  top_connection: z.enum(["stud", "flat"]),
};
function validSize(placement: { width: number; height: number }) {
  return supportedFootprint(placement.width, placement.height);
}
const sizeMessage = "Placement exceeds the supported footprint sizes.";
export const mosaicPlacementSchema = z.object(placementFields).refine(validSize, sizeMessage);
export const savedPlacementSchema = z
  .strictObject({
    ...placementFields,
    id: z.string().min(1).max(64),
    p: z
      .string()
      .min(1)
      .max(120)
      .regex(/^[^:\s]+$/u),
    c: z
      .int()
      .min(0)
      .max(2 ** 31 - 1),
  })
  .refine(validSize, sizeMessage);

export const mosaicRestoreRequestSchema = z.strictObject({
  width: side,
  height: side,
  baseplate_size: baseplateSize,
  baseplate_color_id: z.int().nullable().default(null),
  fill_strategy: fillStrategySchema.default("balanced"),
  placements: z
    .array(savedPlacementSchema)
    .min(1)
    .max(MAX_BASEPLATE_SIDE ** 2),
});

const mosaic = z.object({
  id: z.string(),
  width: side,
  height: side,
  baseplate_size: baseplateSize.nullable().default(null),
  fill_strategy: fillStrategySchema.default("balanced"),
  render_revision: z.string(),
  asset_base_url: z.string().default(""),
  baseplate_color_id: z.int().nullable().default(null),
  baseplate_rgb: z
    .string()
    .regex(/^[0-9A-F]{6}$/u)
    .default("F4F4F5"),
  coverage: z.literal("reserved-envelope").default("reserved-envelope"),
  cells: z.array(mosaicCellSchema),
  placements: z.array(mosaicPlacementSchema),
  color_swatches: colorSwatchesSchema.optional(),
  catalog_entries: z.array(tileCatalogEntrySchema).default([]),
});
type Grid = z.output<typeof mosaic>;

interface GridOwners {
  grid: Grid;
  taken: Uint8Array;
}

function claimStud({ grid, taken }: GridOwners, placement: MosaicPlacement, index: number) {
  if (taken[index] === 1) {
    return "Placements overlap.";
  }
  taken[index] = 1;
  const cell = grid.cells[index];
  if (cell?.placement_id !== placement.id || cell.p !== placement.p || cell.c !== placement.c) {
    return "Cell does not match its owning placement.";
  }
  return null;
}

function claimFootprint(owners: GridOwners, placement: MosaicPlacement) {
  const right = placement.x + placement.width;
  const bottom = placement.y + placement.height;
  if (right > owners.grid.width || bottom > owners.grid.height) {
    return "Placement extends outside the baseplate.";
  }
  for (let row = placement.y; row < bottom; row += 1) {
    for (let col = placement.x; col < right; col += 1) {
      const error = claimStud(owners, placement, row * owners.grid.width + col);
      if (error !== null) {
        return error;
      }
    }
  }
  return null;
}

function ownershipError(grid: Grid) {
  if (grid.cells.length !== grid.width * grid.height) {
    return `cells length ${grid.cells.length} != width*height (${grid.width * grid.height})`;
  }
  if (new Set(grid.placements.map((placement) => placement.id)).size !== grid.placements.length) {
    return "Placement IDs must be unique.";
  }
  const owners = { grid, taken: new Uint8Array(grid.cells.length) };
  for (const placement of grid.placements) {
    const error = claimFootprint(owners, placement);
    if (error !== null) {
      return error;
    }
  }
  return owners.taken.includes(0) ? "Placements must cover every baseplate stud." : null;
}
export const mosaicResponseSchema = mosaic
  .superRefine((response, context) => {
    const message = ownershipError(response);
    if (message !== null) {
      context.addIssue({ code: "custom", message });
    }
  })
  .transform((response) => ({ ...response, piece_count: response.placements.length }));

const selectionFlag = z.union([
  z.boolean(),
  z.literal([0, 1]).transform(Boolean),
  z.stringbool({
    truthy: ["1", "on", "t", "true", "y", "yes"],
    falsy: ["0", "off", "f", "false", "n", "no"],
  }),
]);
export const mosaicSelectionRequestSchema = z
  .object({
    collections: z.array(collectionKeySchema).max(500).nullable().default(null),
    allowed: z.array(z.string()).min(1).max(100_000).nullable().default(null),
    all_supported: selectionFlag.default(false),
    excluded: z.array(z.string()).max(100_000).default([]),
  })
  .refine(
    (selection) => (selection.allowed !== null) !== selection.all_supported,
    "Supply either allowed entries or all_supported=true.",
  )
  .refine(
    (selection) => selection.allowed === null || selection.excluded.length === 0,
    "excluded requires all_supported=true.",
  );
export const mosaicSelectionResponseSchema = z.object({ id: z.string(), entry_count: z.int() });

export type FillStrategy = z.infer<typeof fillStrategySchema>;
export type PieceTypeMask = z.infer<typeof pieceTypeMaskSchema>;
export type MosaicCrop = z.infer<typeof mosaicCropSchema>;
export type MosaicCell = z.infer<typeof mosaicCellSchema>;
export type MosaicPlacement = z.infer<typeof mosaicPlacementSchema>;
export type SavedPlacement = z.infer<typeof savedPlacementSchema>;
export type MosaicRestoreRequest = z.infer<typeof mosaicRestoreRequestSchema>;
export type MosaicResponse = z.infer<typeof mosaicResponseSchema>;
export type MosaicSelectionRequest = z.infer<typeof mosaicSelectionRequestSchema>;
export type MosaicSelectionResponse = z.infer<typeof mosaicSelectionResponseSchema>;
