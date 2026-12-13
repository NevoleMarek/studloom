import { z } from "zod";

const shapeFields = {
  dimensions_studs: z.array(z.number()),
  height_ldu: z.number(),
  top_connection: z.string(),
};
export const solidSchema = z.looseObject({
  ...shapeFields,
  ldraw_part_id: z.string(),
  bricklink_ids: z.array(z.string()),
});
export const identitySchema = z.looseObject({
  path: z.string(),
  source_bricklink_ids: z.array(z.string()),
  bricklink_ids: z.array(z.string()),
});
export async function reviews<T extends z.ZodType>(file: string, schema: T) {
  return z
    .object({ reviewed_at: z.string(), method: z.string(), parts: z.record(z.string(), schema) })
    .parse(await Bun.file(file).json());
}
export const geometrySchema = z
  .object({ ...shapeFields, decorated: z.boolean() })
  .partial()
  .extend({ ldraw_part_id: z.string() });
const colorRow = z.object({
  rebrickableId: z.union([z.string(), z.int()]),
  bricklinkId: z.unknown(),
  name: z.string(),
  bricklinkName: z.string().nullable(),
});
export const colorSchema = z.object({
  colours: z.array(colorRow),
  generatedAt: z.string(),
  licence: z.string(),
  creditText: z.string(),
  source: z.object({ crosswalk: z.unknown() }),
});
