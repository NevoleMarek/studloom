import type { RegularPart, ShapeProfile } from "@lego-art/shared";

export interface ShapePart extends RegularPart {
  profile: ShapeProfile;
}
type Point2 = [number, number];
const rectangle = (width: number, depth: number): Point2[] => [
  [0, 0],
  [width, 0],
  [width, depth],
  [0, depth],
];
function circle(cx: number, cy: number, radius: number): Point2[] {
  return Array.from({ length: 32 }, (_unused, index) => {
    const angle = (index * Math.PI * 2) / 32;
    return [
      Number((cx + radius * Math.cos(angle)).toFixed(6)),
      Number((cy + radius * Math.sin(angle)).toFixed(6)),
    ];
  });
}
const grid = (width: number, depth: number): Point2[] =>
  Array.from({ length: width * depth }, (_unused, index) => [
    (index % width) + 0.5,
    Math.floor(index / width) + 0.5,
  ]);
function profile(
  outline: Point2[],
  studs: Point2[] = [],
  options: { holes?: Point2[][]; surface?: ShapeProfile["surface"] } = {},
): ShapeProfile {
  const { holes = [], surface = "flat" } = options;
  return {
    outline,
    studs,
    holes,
    surface,
    slope_axis: surface === "flat" ? null : "y",
    low_height_ldu: surface === "flat" ? null : 4,
  };
}

const registry = new Map<string, ShapePart>();
function add(
  [part, width, depth, height, model]: [string, number, number, number, string?],
  face: ShapeProfile,
) {
  registry.set(part, {
    ldraw_id: model ?? `${part}.dat`,
    width,
    depth,
    height,
    profile: face,
    top_connection: face.studs.length > 0 ? "stud" : "flat",
  });
}

const crossHole: Point2[] = [
  [0.9, 0.7],
  [1.1, 0.7],
  [1.1, 0.9],
  [1.3, 0.9],
  [1.3, 1.1],
  [1.1, 1.1],
  [1.1, 1.3],
  [0.9, 1.3],
  [0.9, 1.1],
  [0.7, 1.1],
  [0.7, 0.9],
  [0.9, 0.9],
];
add(["3062a", 1, 1, 24], profile(circle(0.5, 0.5, 0.5), grid(1, 1)));
add(["3941", 2, 2, 24, "6143.dat"], profile(circle(1, 1, 1), grid(2, 2), { holes: [crossHole] }));
add(["6141", 1, 1, 8], profile(circle(0.5, 0.5, 0.5), grid(1, 1)));
add(["4032a", 2, 2, 8], profile(circle(1, 1, 1), grid(2, 2), { holes: [crossHole] }));
add(
  ["60474", 4, 4, 8],
  profile(
    circle(2, 2, 2),
    grid(4, 4).filter(([column, row]) => (column - 2) ** 2 + (row - 2) ** 2 <= 2.6),
    { holes: [circle(2, 2, 0.4)] },
  ),
);
for (const [part, size] of [
  ["98138", 1],
  ["4150", 2],
  ["14769", 2],
  ["67095", 3],
] as const) {
  add([part, size, size, 8], profile(circle(size / 2, size / 2, size / 2)));
}
add(["15535", 2, 2, 8], profile(circle(1, 1, 1), [], { holes: [circle(1, 1, 0.3)] }));
const corner: Point2[] = [
  [0, 0],
  [2, 0],
  [2, 1],
  [1, 1],
  [1, 2],
  [0, 2],
];
for (const [part, height, studded] of [
  ["2357", 24, true],
  ["2420", 8, true],
  ["14719", 8, false],
] as const) {
  add(
    [part, 2, 2, height],
    profile(
      corner,
      studded
        ? [
            [0.5, 0.5],
            [1.5, 0.5],
            [0.5, 1.5],
          ]
        : [],
    ),
  );
}
for (const [part, size] of [
  ["26601", 2],
  ["2450", 3],
  ["30503", 4],
] as const) {
  add(
    [part, size, size, 8],
    profile(
      [
        [0, 0],
        [size - 2, 0],
        [size, 2],
        [size, size],
        [0, size],
      ],
      grid(size, size).filter(([column, row]) => column - row < size - 2 + 0.01),
    ),
  );
}
add(
  ["35787", 2, 2, 8],
  profile([
    [0, 0],
    [1.85, 0],
    [0, 1.85],
  ]),
);
const offsetParts: [string, number, number, Point2[]][] = [
  ["3794a", 2, 1, [[1, 0.5]]],
  ["3794b", 2, 1, [[1, 0.5]]],
  ["15573", 2, 1, [[1, 0.5]]],
  ["87580", 2, 2, [[1, 1]]],
  [
    "34103",
    3,
    1,
    [
      [1, 0.5],
      [2, 0.5],
    ],
  ],
  [
    "33909",
    2,
    2,
    [
      [0.5, 1.5],
      [1.5, 1.5],
    ],
  ],
];
for (const [part, width, depth, studs] of offsetParts) {
  add([part, width, depth, 8], profile(rectangle(width, depth), studs));
}
for (const [part, width, depth] of [
  ["3040a", 1, 2],
  ["3040b", 1, 2],
  ["3039", 2, 2],
  ["3038", 3, 2],
  ["3037", 4, 2],
  ["4286", 1, 3],
  ["3298", 2, 3],
  ["3297", 4, 3],
] as const) {
  add(
    [part, width, depth, 24],
    profile(
      rectangle(width, depth),
      grid(width, 1).map(([column]) => [column, depth - 0.5]),
      { surface: "slope" },
    ),
  );
}
add(["54200", 1, 1, 15.6], profile(rectangle(1, 1), [], { surface: "slope" }));
for (const [part, width, depth, height] of [
  ["11477", 1, 2, 16],
  ["15068", 2, 2, 16],
  ["50950", 1, 3, 24],
  ["61678", 1, 4, 24],
  ["88930", 4, 2, 16],
] as const) {
  add([part, width, depth, height], profile(rectangle(width, depth), [], { surface: "curved" }));
}

export const SHAPE_PARTS = Object.fromEntries(registry);
Object.setPrototypeOf(SHAPE_PARTS, null);
