import reviewedOverrides from "./palette-overrides.json";

// Bump when a reviewed swatch or its application rule changes.
export const PALETTE_REVISION = "hybrid-rgb-v1";

// Rebrickable color ID keys. See spec/palette.md for rule names and evidence.
const overrides: Readonly<Partial<Record<number, { importedRgb: string; effectiveRgb: string }>>> =
  reviewedOverrides;

export function effectivePaletteRgb(id: number, importedRgb: string): string {
  const override = overrides[id];
  return override && override.importedRgb === importedRgb.toUpperCase()
    ? override.effectiveRgb
    : importedRgb;
}
