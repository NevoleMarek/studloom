import { z } from "zod";

export const brickLinkPartIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/u);
export const brickLinkColorIdSchema = z.int().nonnegative();
export const mappingSourceSchema = z.object({
  name: z.string(),
  url: z.string(),
  license: z.string(),
});
export const brickLinkMappingsSchema = z.object({
  version: z.string(),
  sources: z.array(mappingSourceSchema),
  parts: z.record(z.string(), z.array(brickLinkPartIdSchema)),
  colors: z.record(z.string(), z.array(brickLinkColorIdSchema)),
});
export const extraPieceQuantitySchema = z.object({
  part_id: z
    .string()
    .max(120)
    .regex(/^[A-Za-z0-9][^:\s]*$/u),
  color_id: brickLinkColorIdSchema,
  quantity: z.int().min(1).max(99_999),
});
export const brickLinkExportRequestSchema = z.object({ extras: z.array(extraPieceQuantitySchema) });
export const brickLinkItemSchema = z.object({
  part_id: z.string(),
  color_id: z.int(),
  quantity: z.int().positive(),
});
export const brickLinkOmissionSchema = brickLinkItemSchema.extend({ reasons: z.array(z.string()) });
export const brickLinkExportSchema = z.object({
  mosaic_id: z.string(),
  mapping_version: z.string(),
  sources: z.array(mappingSourceSchema),
  total_pieces: z.int(),
  mapped_pieces: z.int(),
  total_rows: z.int(),
  mapped_rows: z.int(),
  items: z.array(brickLinkItemSchema),
  omissions: z.array(brickLinkOmissionSchema),
});

export type BrickLinkPartId = z.infer<typeof brickLinkPartIdSchema>;
export type BrickLinkColorId = z.infer<typeof brickLinkColorIdSchema>;
export type MappingSource = z.infer<typeof mappingSourceSchema>;
export type BrickLinkMappings = z.infer<typeof brickLinkMappingsSchema>;
export type ExtraPieceQuantity = z.infer<typeof extraPieceQuantitySchema>;
export type BrickLinkExportRequest = z.infer<typeof brickLinkExportRequestSchema>;
export type BrickLinkItem = z.infer<typeof brickLinkItemSchema>;
export type BrickLinkOmission = z.infer<typeof brickLinkOmissionSchema>;
export type BrickLinkExport = z.infer<typeof brickLinkExportSchema>;
