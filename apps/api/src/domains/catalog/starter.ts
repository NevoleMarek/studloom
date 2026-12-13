import { REGULAR_PARTS, effectivePaletteRgb, tileCatalogEntrySchema } from "@lego-art/shared";
import { SHAPE_PARTS } from "@api/lib/geometry/shape-contracts";

// Rebrickable ID -> name, imported RGB, explicitly mapped LDraw color code.
const colors = {
  0: ["Black", "05131D", 0],
  1: ["Blue", "0055BF", 1],
  2: ["Green", "237841", 2],
  4: ["Red", "C91A09", 4],
  10: ["Bright Green", "4B9F4A", 10],
  14: ["Yellow", "F2CD37", 14],
  15: ["White", "FFFFFF", 15],
  19: ["Tan", "E4CD9E", 19],
  25: ["Orange", "FE8A18", 25],
  28: ["Dark Tan", "958A73", 28],
  70: ["Reddish Brown", "582A12", 70],
  71: ["Light Bluish Gray", "A0A5A9", 71],
  72: ["Dark Bluish Gray", "6C6E68", 72],
  78: ["Light Nougat", "F6D7B3", 78],
  84: ["Medium Nougat", "AA7D55", 84],
  272: ["Dark Blue", "0A3463", 272],
  320: ["Dark Red", "720E0F", 320],
  323: ["Light Aqua", "ADC3C0", 323],
  378: ["Sand Green", "A0BCAC", 378],
  379: ["Sand Blue", "6074A1", 379],
  484: ["Dark Orange", "A95500", 484],
} as const;

const categories = {
  tiles: [19, "Tiles"],
  "round-tiles": [67, "Tiles Round and Curved"],
  plates: [14, "Plates"],
  bricks: [11, "Bricks"],
} as const;

// Each list contains observed colors for this design. See apps/api/README.md.
const designs: readonly [
  partId: string,
  name: string,
  family: keyof typeof categories,
  colorIds: readonly (keyof typeof colors)[],
][] = [
  [
    "3070b",
    "Tile 1 x 1 with Groove",
    "tiles",
    [0, 1, 2, 4, 10, 14, 15, 19, 25, 28, 70, 71, 72, 78, 84, 272, 320, 323, 378, 379, 484],
  ],
  ["3069b", "Tile 1 x 2 with Groove", "tiles", [0, 1, 2, 4, 14, 15, 19, 28, 70, 71, 72, 272, 378]],
  ["3068b", "Tile 2 x 2 with Groove", "tiles", [0, 1, 2, 4, 14, 15, 19, 70, 71, 72]],
  [
    "98138",
    "Tile Round 1 x 1",
    "round-tiles",
    [0, 1, 2, 4, 10, 14, 15, 19, 25, 70, 71, 72, 78, 84, 323, 379],
  ],
  ["3024", "Plate 1 x 1", "plates", [0, 1, 2, 4, 14, 15, 19, 25, 70, 71, 72]],
  ["3023", "Plate 1 x 2", "plates", [0, 1, 2, 4, 14, 15, 19, 70, 71, 72]],
  ["3005", "Brick 1 x 1", "bricks", [0, 1, 2, 4, 14, 15, 19, 70, 71, 72]],
  ["3004", "Brick 1 x 2", "bricks", [0, 1, 2, 4, 14, 15, 19, 70, 71, 72]],
];

const knownElements: Readonly<Record<string, string>> = {
  "3070b:0": "307026",
  "3070b:4": "307021",
};

export const starterEntries = designs.flatMap(([partId, name, family, colorIds]) => {
  const shape = SHAPE_PARTS[partId];
  const geometry = shape ?? REGULAR_PARTS[partId];
  if (!geometry) {
    throw new Error(`Missing starter geometry for ${partId}`);
  }
  const [categoryId, categoryName] = categories[family];
  return colorIds.map((id) => {
    const [colorName, rgb, ldrawId] = colors[id];
    const element = knownElements[`${partId}:${id}`];
    return tileCatalogEntrySchema.parse({
      part_id: partId,
      part_name: name,
      color_id: id,
      color_name: colorName,
      rgb: effectivePaletteRgb(id, rgb),
      ldraw_color_id: ldrawId,
      element_id: element ?? null,
      element_ids: element === undefined ? [] : [element],
      evidence: element === undefined ? ["inventory_parts"] : ["elements", "inventory_parts"],
      dimensions_studs: [geometry.width, geometry.depth],
      height_ldu: geometry.height,
      shape_profile: shape?.profile ?? null,
      ldraw_part_id: geometry.ldraw_id,
      geometry_status: "verified",
      geometry_reason: null,
      placement_compatibility: "supported",
      placement_reason: null,
      top_connection: geometry.top_connection,
      bottom_connection: "stud",
      category_id: categoryId,
      category_name: categoryName,
      brick_family: family,
    });
  });
});
