import { expect, test } from "bun:test";
import { generateMosaic, validatePalette } from "./index";
import { blackPhoto, failureMessage, part, photo } from "./generation-test-fixtures";

test("a 4×3 board backtracks from a horizontal 3×2 rectangle and fills with two rotated pieces", async () => {
  const mosaic = await generateMosaic(await blackPhoto(), { width: 4, height: 3 }, [
    part("rectangle", [3, 2]),
  ]);
  expect(mosaic.placements.map((piece) => [piece.x, piece.y, piece.rotation])).toEqual([
    [0, 0, 90],
    [2, 0, 90],
  ]);
  expect(mosaic.cells.map((cell) => cell.placement_id)).toEqual([
    "0",
    "0",
    "1",
    "1",
    "0",
    "0",
    "1",
    "1",
    "0",
    "0",
    "1",
    "1",
  ]);
});

test("capped colors of a part are counted separately while its rotations share one budget", async () => {
  const entries = [
    part("unit", [1, 1]),
    part("unit", [1, 1], { color_id: 1, rgb: "010101" }),
    part("large", [2, 2], { rgb: "FFFFFF" }),
  ];
  const mosaic = await generateMosaic(
    await blackPhoto(),
    { width: 3, height: 2, max_copies_per_part: 1 },
    entries,
  );
  expect(
    mosaic.placements
      .map((piece) => `${piece.p}:${piece.c}`)
      .toSorted((left, right) => left.localeCompare(right)),
  ).toEqual(["large:0", "unit:0", "unit:1"]);
  const dominos = await generateMosaic(
    await blackPhoto(),
    { width: 3, height: 2, max_copies_per_part: 2 },
    [part("domino", [2, 1]), part("square", [2, 2], { rgb: "FFFFFF" })],
  );
  expect(
    dominos.placements.map((piece) => piece.p).toSorted((left, right) => left.localeCompare(right)),
  ).toEqual(["domino", "square"]);
});

test("identical capped colors keep each independent identity available after earlier colors run out", async () => {
  const entries = Array.from({ length: 256 }, (unused, index) => part(String(index), [1, 1]));
  const mosaic = await generateMosaic(
    await blackPhoto(),
    { width: 32, height: 32, max_copies_per_part: 4 },
    entries,
  );
  const counts = new Map(
    entries.map((entry) => [
      entry.part_id,
      mosaic.placements.filter((piece) => piece.p === entry.part_id).length,
    ]),
  );
  expect(new Set(counts.values())).toEqual(new Set([4]));
});

test.each([
  [1, "insufficient coverage capacity"],
  [2, "under this repetition cap"],
])(
  "cap %i distinguishes insufficient area from impossible rectangular coverage",
  async (cap, detail) => {
    const entries = [part("unit", [1, 1]), part("square", [2, 2])];
    const pending = generateMosaic(
      await blackPhoto(),
      { width: 3, height: 3, max_copies_per_part: cap },
      entries,
    );
    expect(await failureMessage(pending)).toContain(detail);
  },
);

test.each([
  ["balanced", 16, 16],
  ["fewer_pieces", 10, 8],
  ["fewer_1x1_tiles", 4, 0],
] as const)(
  "%s balances color error and 1×1 counts across a black and white board",
  async (strategy, count, singles) => {
    const entries = [
      part("dark", [1, 1]),
      part("light", [1, 1], { rgb: "FFFFFF" }),
      part("gray-square", [2, 2], { rgb: "090909" }),
      part("light-square", [2, 2], { rgb: "FBFBFB" }),
    ];
    const bytes = await photo(
      4,
      4,
      Array.from({ length: 4 }, () => ["000000", "000000", "FFFFFF", "FFFFFF"]).flat(),
    )
      .png()
      .toBuffer();
    const mosaic = await generateMosaic(
      bytes,
      { width: 4, height: 4, fill_strategy: strategy },
      entries,
    );
    expect(mosaic.piece_count).toBe(count);
    expect(mosaic.placements.filter((piece) => piece.width * piece.height === 1)).toHaveLength(
      singles,
    );
  },
);

test.each([
  ["060206", 300, ["three", "two"]],
  ["060205", 300.4, ["one", "three", "one"]],
] as const)(
  "fewer pieces with first pixel %s and board-wide error increase %d",
  async (first, _increase, expected) => {
    // Balanced matches the three middle studs exactly and uses black at both ends.
    // Two larger pieces make every stud 1E0701: only the endpoint errors change.
    const longPieceRgb = "1E0701";
    const bytes = await photo(5, 1, [first, longPieceRgb, longPieceRgb, longPieceRgb, "000000"])
      .png()
      .toBuffer();
    const mosaic = await generateMosaic(
      bytes,
      { width: 5, height: 1, fill_strategy: "fewer_pieces" },
      [
        part("one", [1, 1]),
        part("two", [2, 1], { rgb: longPieceRgb }),
        part("three", [3, 1], { rgb: longPieceRgb }),
      ],
    );
    expect(mosaic.placements.map((piece) => piece.p)).toEqual([...expected]);
  },
);

test("an equally short packing keeps the balanced layout's more accurate first stud", async () => {
  const bytes = await photo(3, 1, ["000000", "050505", "050505"]).png().toBuffer();
  const mosaic = await generateMosaic(
    bytes,
    { width: 3, height: 1, fill_strategy: "fewer_pieces" },
    [
      part("one", [1, 1]),
      part("two", [2, 1], { rgb: "050505" }),
      part("three", [3, 1], { rgb: "FFFFFF" }),
    ],
  );
  expect(mosaic.placements.map((piece) => piece.p)).toEqual(["one", "two"]);
});

test.each([
  [64, 32, { axis: "x", span: "width", across: "y" }],
  [32, 64, { axis: "y", span: "height", across: "x" }],
] as const)(
  "bridges internal seams across the %i×%i board with near matches and rejects visually wrong bridges",
  async (width, height, { axis, span, across }) => {
    const entries = [part("square", [2, 2]), part("short", [1, 2], { rgb: "010101" })];
    const mosaic = await generateMosaic(
      await blackPhoto(),
      { width, height, baseplate_size: 32 },
      entries,
    );
    const bands = mosaic.placements
      .filter((piece) => piece[axis] < 32)
      .filter((piece) => piece[axis] + piece[span] > 32)
      .map((piece) => Math.floor(piece[across] / 8));
    expect(new Set(bands)).toEqual(new Set([0, 1, 2, 3]));
    const accurate = await generateMosaic(
      await blackPhoto(),
      { width, height, baseplate_size: 32 },
      [part("square", [2, 2]), part("short", [1, 2], { rgb: "FFFFFF" })],
    );
    expect(new Set(accurate.placements.map((piece) => piece.p))).toEqual(new Set(["square"]));
  },
);

test("a painted seam keeps tiles and bricks on their own sides as their black supply runs out", async () => {
  const entries = (
    [
      ["tiles", 8],
      ["bricks", 24],
    ] as const
  ).flatMap(([family, height]) => {
    const geometry = { brick_family: family, height_ldu: height };
    return [
      part(family, [2, 4], geometry),
      part(family, [2, 4], { ...geometry, color_id: 1, rgb: "202020" }),
    ];
  });
  const mosaic = await generateMosaic(
    await blackPhoto(),
    {
      width: 64,
      height: 32,
      baseplate_size: 32,
      max_copies_per_part: 64,
      piece_type_mask: {
        width: 64,
        height: 32,
        cells: ("1".repeat(32) + "3".repeat(32)).repeat(32),
      },
    },
    entries,
  );
  const expectedRow = [
    ...Array.from({ length: 32 }, () => "tiles"),
    ...Array.from({ length: 32 }, () => "bricks"),
  ];
  expect(mosaic.cells.map((cell) => cell.p)).toEqual(
    Array.from({ length: 32 }, () => expectedRow).flat(),
  );
  const keys = mosaic.placements.map((piece) => `${piece.p}:${piece.c}`);
  expect(keys.toSorted()).toEqual(
    ["bricks:0", "bricks:1", "tiles:0", "tiles:1"].flatMap((key) =>
      Array.from({ length: 64 }, () => key),
    ),
  );
});

test.each(["1212", "1200"])(
  "mask %s places vertical dominos over compatible painted or Any studs",
  async (cells) => {
    const mosaic = await generateMosaic(
      await blackPhoto(),
      { width: 2, height: 2, piece_type_mask: { width: 2, height: 2, cells } },
      [
        part("plate", [2, 1], { brick_family: "plates" }),
        part("tile", [2, 1], { brick_family: "tiles" }),
      ],
    );
    expect(mosaic.placements.map((piece) => [piece.p, piece.rotation])).toEqual([
      ["tile", 90],
      ["plate", 90],
    ]);
  },
);

function cutawayPalette() {
  return [
    part("cutaway", [3, 3], {
      brick_family: "tiles",
      shape_profile: {
        outline: [
          [0, 0],
          [3, 0],
          [3, 2],
          [2, 2],
          [2, 3],
          [0, 3],
        ],
        holes: [
          [
            [1, 1],
            [2, 1],
            [2, 2],
            [1, 2],
          ],
        ],
        studs: [],
        surface: "flat",
        slope_axis: null,
        low_height_ldu: null,
      },
    }),
    part("plate", [1, 1], { brick_family: "plates" }),
  ];
}

test("all-Any paint preserves the unmasked cutaway tile's complete placement", async () => {
  const bytes = await blackPhoto();
  const options = { width: 3, height: 3, baseplate_rgb: "000000" };
  const entries = cutawayPalette();
  const plain = await generateMosaic(bytes, options, entries);
  const any = await generateMosaic(
    bytes,
    { ...options, piece_type_mask: { width: 3, height: 3, cells: "000000000" } },
    entries,
  );
  expect(plain.placements.map((piece) => piece.p)).toEqual(["cutaway"]);
  expect(any.placements).toEqual(plain.placements);
});

test.each([
  ["center hole", "000020000"],
  ["exposed corner", "000000002"],
])(
  "painting a plate in the %s rules out the tile's entire attachment envelope",
  async (_detail, cells) => {
    const mosaic = await generateMosaic(
      await blackPhoto(),
      {
        width: 3,
        height: 3,
        baseplate_rgb: "000000",
        piece_type_mask: { width: 3, height: 3, cells },
      },
      cutawayPalette(),
    );
    expect(mosaic.placements.map((piece) => piece.p)).toEqual(
      Array.from({ length: 9 }, () => "plate"),
    );
  },
);

test("missing painted families report a mask-specific recovery", async () => {
  const pending = generateMosaic(
    await blackPhoto(),
    { width: 1, height: 1, piece_type_mask: { width: 1, height: 1, cells: "1" } },
    [part("slope", [1, 1], { brick_family: "slopes" })],
  );
  expect(await failureMessage(pending)).toContain("erase painted regions");
});

test("only reviewed plain parts can use extended rectangular dimensions", () => {
  const long = part("60479", [1, 12]);
  expect(() => {
    validatePalette([long]);
  }).not.toThrow();
  for (const entry of [
    { ...long, decorated: true },
    { ...long, part_id: "unreviewed" },
    { ...long, height_ldu: 0 },
    { ...long, rgb: null },
    { ...long, bottom_connection: "clip" },
  ]) {
    expect(() => {
      validatePalette([entry]);
    }).toThrow("not a supported stud-attached part/color");
  }
});
