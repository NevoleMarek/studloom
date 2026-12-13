import type { TileCatalogEntry } from "./mosaic-types";

export type CatalogColor = Pick<TileCatalogEntry, "color_id" | "color_name"> &
  Partial<Pick<TileCatalogEntry, "rgb">>;

// Rebrickable names identify the dominant color even for tinted grays,
// reddish browns, and finish names such as Opal Trans-Brown.
const families = [
  /(?:black|white|gr[ae]y|clear|silver|titanium|metal)$|^speckle (?:black|dbgray)-|^trans-black ir lens$|^glow in dark (?:opaque|trans)$/i,
  /(?:tan|nougat|buff)$/i,
  /brown$/i,
  /(?:copper|terracotta)$/i,
  /(?:red|rust)$/i,
  /(?:orange|curry)$/i,
  /(?:yellow|gold|brass|lemon)$/i,
  /(?:green|lime)$/i,
  /(?:turquoise|aqua|cyan|teal blue)$/i,
  /(?:blue|azure)$/i,
  /(?:purple|violet|lavender|lilac)$/i,
  /(?:pink|magenta|salmon|coral|rose)$/i,
];

function linear(channel: number) {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function shade(color: CatalogColor) {
  const name = color.color_name.trim();
  const family = families.findIndex((pattern) => pattern.test(name));
  const hex = color.rgb ?? "";
  const valid = /^[\da-f]{6}$/i.test(hex);
  const rgb = parseInt(hex, 16);
  const luminance =
    0.2126 * linear((rgb >> 16) & 255) +
    0.7152 * linear((rgb >> 8) & 255) +
    0.0722 * linear(rgb & 255);
  return {
    // Unnamed colors and catalog placeholders follow the swatches.
    family:
      !name || name.startsWith("[")
        ? families.length + 1
        : family >= 0
          ? family
          : families.length,
    luminance: valid ? luminance : -1,
    name,
  };
}

/** Order catalog swatches by family, then perceptual lightness (light to dark). */
export function sortCatalogColors<T extends CatalogColor>(
  colors: Iterable<T>,
): T[] {
  return Array.from(colors, (color) => ({ color, ...shade(color) }))
    .sort(
      (a, b) =>
        a.family - b.family ||
        b.luminance - a.luminance ||
        a.name.localeCompare(b.name, "en") ||
        a.color.color_id - b.color.color_id,
    )
    .map(({ color }) => color);
}

export function catalogColorRanks(catalog: Iterable<CatalogColor>) {
  const colors = new Map<number, CatalogColor>();
  for (const color of catalog) {
    if (color.color_name?.trim()) colors.set(color.color_id, color);
  }
  return new Map(
    sortCatalogColors(colors.values()).map((color, index) => [
      color.color_id,
      index,
    ]),
  );
}
