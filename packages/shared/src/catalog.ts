import { z } from "zod";

export const brickFamilySchema = z.enum([
  "bricks",
  "round-bricks",
  "modified-bricks",
  "plates",
  "round-plates",
  "modified-plates",
  "tiles",
  "round-tiles",
  "modified-tiles",
  "slopes",
  "curved-slopes",
]);
export const collectionKeySchema = z
  .string()
  .max(32)
  .regex(/^(?:basic|printed|theme:[0-9]+)$/u);
export const footprintSizeSchema = z
  .string()
  .regex(/^(?:1x(?:[1-9]|1[0-2])|2x(?:[2-9]|1[0-2])|3x[34]|4x4)$/u);

export function supportedFootprint(width: number, depth: number) {
  const shorter = Math.min(width, depth);
  const longer = Math.max(width, depth);
  return (
    Number.isInteger(width) &&
    Number.isInteger(depth) &&
    shorter >= 1 &&
    (longer <= 4 || (shorter <= 2 && longer <= 12))
  );
}

export const artworkSourceSchema = z.object({
  path: z.string(),
  sha256: z.string(),
  author: z.string(),
  license: z.string(),
});

export const tileArtworkSchema = z
  .object({
    image_url: z
      .string()
      .max(2_000_000)
      .regex(
        /^(?:data:image\/png;base64,[A-Za-z0-9+/=]+|\/v1\/catalog\/artwork\/[a-f0-9]{64}\/[^/]+\/\d+\.png)$/u,
      ),
    width: z.int().min(1).max(4),
    height: z.int().min(1).max(4),
    sample_width: z.int(),
    sample_height: z.int(),
    samples: z.array(z.string().regex(/^[0-9A-Fa-f]{6}$/u)),
    orientation: z.literal("ldraw-x-right-z-up"),
    license: z.literal("CC BY 4.0"),
    sources: z.array(artworkSourceSchema),
  })
  .refine(
    (art) => art.sample_width === art.width * 4 && art.sample_height === art.height * 4,
    "Artwork samples require four pixels per stud on each axis",
  )
  .refine(
    (art) => art.samples.length === art.sample_width * art.sample_height,
    "Artwork samples must be row-major RGB hex values",
  );

const point = z.tuple([z.number(), z.number()]);
const polygon = z.array(point).min(3);

export const shapeProfileSchema = z
  .object({
    outline: polygon,
    holes: z.array(polygon).default([]),
    studs: z.array(point).default([]),
    surface: z.enum(["flat", "slope", "curved"]).default("flat"),
    slope_axis: z.literal("y").nullable().default(null),
    low_height_ldu: z.number().nullable().default(null),
  })
  .refine(
    (shape) =>
      shape.surface === "flat" ||
      (shape.slope_axis === "y" && shape.low_height_ldu !== null && shape.low_height_ldu > 0),
    "Sloped surfaces require their reviewed height and axis",
  );

const nullableText = z.string().nullable().default(null);
const nullableInteger = z.int().nullable().default(null);
const nullableNumber = z.number().nullable().default(null);
const dimensions = z.tuple([z.int(), z.int()]).nullable().default(null);
const triple = z.tuple([z.number(), z.number(), z.number()]);
const geometry = {
  geometry_status: z.string().default("unknown"),
  geometry_reason: z.string().nullable().default("No verified geometry"),
  dimensions_studs: dimensions,
  height_ldu: nullableNumber,
};

export const tileCatalogEntrySchema = z
  .object({
    part_id: z.string(),
    color_id: z.int(),
    part_name: z.string(),
    color_name: z.string(),
    shape_profile: shapeProfileSchema.nullable().default(null),
    element_id: nullableText,
    element_ids: z.array(z.string()).default([]),
    rgb: nullableText,
    ldraw_color_id: nullableInteger,
    category_id: nullableInteger,
    category_name: nullableText,
    brick_family: brickFamilySchema.nullable().default(null),
    ...geometry,
    geometry_mapping_source: nullableText,
    geometry_inherited_from: nullableText,
    geometry_orientation: nullableText,
    geometry_bounds_ldu: z.tuple([triple, triple]).nullable().default(null),
    geometry_bbox_ldu: triple.nullable().default(null),
    ldraw_part_id: nullableText,
    placement_compatibility: z.string().default("review"),
    placement_reason: z.string().nullable().default("No verified attachment and footprint"),
    bottom_connection: nullableText,
    top_connection: nullableText,
    observed_first_year: nullableInteger,
    observed_last_year: nullableInteger,
    evidence: z.array(z.string()).default([]),
    artwork: tileArtworkSchema.nullable().default(null),
    artwork_reason: nullableText,
    decorated: z.boolean().default(false),
  })
  .superRefine((entry, context) => {
    const { shape_profile: shape, dimensions_studs: size, artwork } = entry;
    if (shape && !size) {
      context.addIssue({
        code: "custom",
        message: "Physical shape requires a reserved stud envelope",
      });
    }
    if (
      shape &&
      size &&
      [shape.outline, ...shape.holes, shape.studs].some((points) =>
        points.some(
          ([horizontal, vertical]) =>
            horizontal < 0 || horizontal > size[0] || vertical < 0 || vertical > size[1],
        ),
      )
    ) {
      context.addIssue({
        code: "custom",
        message: "Physical shape extends outside its reserved stud envelope",
      });
    }
    if (artwork && (size?.[0] !== artwork.width || size[1] !== artwork.height)) {
      context.addIssue({
        code: "custom",
        message: "Artwork dimensions must match the catalog footprint",
      });
    }
  });

export const tileCatalogResponseSchema = z.object({
  revision: z.string(),
  entries: z.array(tileCatalogEntrySchema),
});
export const brickFamilyCountSchema = z.object({
  key: brickFamilySchema,
  label: z.string(),
  ready_count: z.int(),
});
export const footprintSizeCountSchema = z.object({
  key: footprintSizeSchema,
  ready_count: z.int(),
});
const pagination = { total: z.int(), offset: z.int(), limit: z.int() };
export const partCatalogResponseSchema = tileCatalogResponseSchema.extend({
  families: z.array(brickFamilyCountSchema).default([]),
  sizes: z.array(footprintSizeCountSchema).default([]),
  ...pagination,
});
export const designCatalogEntrySchema = z.object({
  part_id: z.string(),
  part_name: z.string(),
  category_id: nullableInteger,
  category_name: nullableText,
  observed_color_count: z.int(),
  color_status: z.enum(["unknown", "observed"]),
  selectable: z.literal(false).default(false),
  ...geometry,
});
export const designCatalogResponseSchema = z.object({
  revision: z.string(),
  entries: z.array(designCatalogEntrySchema),
  total_designs: z.int(),
  ...pagination,
});
export const themeCatalogEntrySchema = z.object({
  theme_id: z.int(),
  name: z.string(),
  parent_id: z.int().nullable(),
  path: z.string(),
  ready_count: z.int(),
});
export const colorSwatchesSchema = z.record(z.string(), z.string().regex(/^[A-F0-9]{6}$/u));
export const themeCatalogResponseSchema = z.object({
  color_swatches: colorSwatchesSchema.optional(),
  revision: z.string(),
  entries: z.array(themeCatalogEntrySchema),
  basic_families: z.array(brickFamilyCountSchema),
});

export type BrickFamily = z.infer<typeof brickFamilySchema>;
export type CollectionKey = z.infer<typeof collectionKeySchema>;
export type FootprintSize = z.infer<typeof footprintSizeSchema>;
export type ArtworkSource = z.infer<typeof artworkSourceSchema>;
export type TileArtwork = z.infer<typeof tileArtworkSchema>;
export type ShapeProfile = z.infer<typeof shapeProfileSchema>;
export type TileCatalogEntry = z.infer<typeof tileCatalogEntrySchema>;
export type TileCatalogResponse = z.infer<typeof tileCatalogResponseSchema>;
export type BrickFamilyCount = z.infer<typeof brickFamilyCountSchema>;
export type FootprintSizeCount = z.infer<typeof footprintSizeCountSchema>;
export type PartCatalogResponse = z.infer<typeof partCatalogResponseSchema>;
export type DesignCatalogEntry = z.infer<typeof designCatalogEntrySchema>;
export type DesignCatalogResponse = z.infer<typeof designCatalogResponseSchema>;
export type ThemeCatalogEntry = z.infer<typeof themeCatalogEntrySchema>;
export type ThemeCatalogResponse = z.infer<typeof themeCatalogResponseSchema>;

export const FAMILY_LABELS: Record<BrickFamily, string> = {
  bricks: "Bricks",
  "round-bricks": "Round Bricks",
  "modified-bricks": "Modified Bricks",
  plates: "Plates",
  "round-plates": "Round Plates",
  "modified-plates": "Modified Plates",
  tiles: "Tiles",
  "round-tiles": "Round Tiles",
  "modified-tiles": "Modified Tiles",
  slopes: "Slopes",
  "curved-slopes": "Curved Slopes",
};
