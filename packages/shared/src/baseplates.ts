import { effectivePaletteRgb } from "./palette";

// Imported baseplate defaults used by catalogs without a matching color row.
export const importedBaseplateRgb = { 2: "237841", 15: "FFFFFF", 71: "A0A5A9" } as const;
type BaseplateColorId = keyof typeof importedBaseplateRgb;
export type BaseplateSwatches = Record<BaseplateColorId, string>;

function rgb(id: BaseplateColorId) {
  return effectivePaletteRgb(id, importedBaseplateRgb[id]);
}

export function baseplateSwatches(): BaseplateSwatches {
  return { 2: rgb(2), 15: rgb(15), 71: rgb(71) };
}
