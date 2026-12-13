import reviewedOverrides from "./palette-overrides.json";

type Overrides = Readonly<Record<number, { importedRgb: string; effectiveRgb: string }>>;

function fingerprint(fields: string[]) {
  let hash = 0n;
  for (const byte of new TextEncoder().encode(fields.join("|"))) {
    hash = BigInt.asUintN(64, hash * 257n + BigInt(byte));
  }
  return hash.toString(16);
}

export function createPalette(overrides: Overrides) {
  function resolve(id: number, importedRgb: string): string {
    const override = overrides[id];
    return override && override.importedRgb.toUpperCase() === importedRgb.toUpperCase()
      ? override.effectiveRgb
      : importedRgb;
  }

  // Fingerprint lookup behavior, including case handling and both fallback paths.
  const signature = Object.entries(overrides).flatMap(([key, { importedRgb }]) => {
    const id = Number(key);
    const original = importedRgb.toUpperCase();
    const changed = original === "AB12CD" ? "ef3456" : "ab12cd";
    return [
      key,
      original,
      resolve(id, original),
      resolve(id, original.toLowerCase()),
      resolve(id, changed),
    ];
  });
  return {
    resolve,
    revision: `hybrid-rgb-v1-${fingerprint([resolve(-1, "ab12cd"), ...signature])}`,
  };
}

export const { resolve: effectivePaletteRgb, revision: PALETTE_REVISION } =
  createPalette(reviewedOverrides);
