import { buildBuyingList, buyingListResponseSchema } from "./buying-list";
import { expect, test } from "bun:test";
import { mosaicPlacementSchema, mosaicResponseSchema } from "./mosaic";
import { seamCoverage } from "./seam-coverage";

const first = {
  id: "0",
  p: "unit",
  c: 0,
  x: 0,
  y: 0,
  width: 1,
  height: 1,
  rotation: 0,
  height_ldu: 8,
  top_connection: "stud",
};
const second = { ...first, id: "1", x: 1 };
const leftCell = { placement_id: "0", p: "unit", c: 0 };
const rightCell = { ...leftCell, placement_id: "1" };
const row = {
  id: "example",
  width: 2,
  height: 1,
  render_revision: "test",
  placements: [first, second],
  cells: [leftCell, rightCell],
};

test.each([
  [3, 5],
  [2, 13],
  [1, 16],
])("rejects unsupported %ix%i placement", (width, height) => {
  expect(mosaicPlacementSchema.safeParse({ ...first, width, height }).success).toBe(false);
});

test("recomputes the piece count from placements after restoring a mosaic", () => {
  expect(mosaicResponseSchema.parse({ ...row, piece_count: 99 }).piece_count).toBe(2);
});

test.each([
  ["overlap", { placements: [first, { ...second, x: 0 }] }],
  ["gap", { placements: [first] }],
  ["wrong owner", { cells: [{ ...leftCell, placement_id: "missing" }, rightCell] }],
  ["wrong part", { cells: [{ ...leftCell, p: "wrong" }, rightCell] }],
  ["wrong color", { cells: [{ ...leftCell, c: 1 }, rightCell] }],
  ["outside", { placements: [first, { ...second, x: 2 }] }],
  ["duplicate ID", { placements: [first, { ...second, id: "0" }], cells: [leftCell, leftCell] }],
] as const)("rejects grid with %s", (_case, change) => {
  expect(mosaicResponseSchema.safeParse({ ...row, ...change }).success).toBe(false);
});

test("a four-plate intersection contributes once to each joint while each plate pair has its own target", () => {
  const catalog_entries = [
    { part_id: "tile", color_id: 0, dimensions_studs: [2, 2] as [number, number] },
    {
      part_id: "triangle",
      color_id: 0,
      dimensions_studs: [2, 2] as [number, number],
      shape_profile: {
        outline: [
          [0, 0],
          [2, 0],
          [0, 2],
        ] as [number, number][],
        holes: [],
      },
    },
  ];
  const cells = Array.from({ length: 12 * 12 }, (_unused, index) => ({
    placement_id: String(index),
    p: "tile",
    c: 0,
  }));
  function lay(
    owner: string,
    [column, firstRow]: [number, number],
    [width, height]: [number, number],
  ) {
    for (let offset = 0; offset < width * height; offset += 1) {
      const index = (firstRow + Math.floor(offset / width)) * 12 + column + (offset % width);
      cells[index] = { placement_id: owner, p: "tile", c: 0 };
    }
  }
  lay("center", [5, 5], [2, 2]);
  lay("top", [5, 0], [2, 3]);
  lay("left", [0, 5], [2, 2]);
  for (const index of [70, 71, 82, 83]) {
    cells[index] = { placement_id: "right", p: "triangle", c: 0 };
  }
  // Counts are 4, 3, 1, 1. Exactly half meets the target.
  expect(
    seamCoverage({ baseplate_size: 6, width: 12, height: 12, cells, catalog_entries }),
  ).toEqual({
    weakest: 1,
    length: 6,
    belowTarget: 2,
    total: 4,
  });
});

test("single baseplates and legacy mosaics with unknown plate size omit the joint summary", () => {
  expect(
    seamCoverage({ baseplate_size: 32, width: 32, height: 32, cells: [], catalog_entries: [] }),
  ).toBeNull();
  expect(seamCoverage({ width: 16, height: 16, cells: [], catalog_entries: [] })).toBeNull();
});

const placements = [
  { ...first, p: "tile10", c: 1, width: 2 },
  { ...first, p: "tile02", c: 9 },
  { ...first, p: "tile2", c: 9 },
  { ...first, p: "tile10", c: 1, rotation: 90, height: 2 },
  { ...first, p: "tile2", c: 2 },
];

const baseline = {
  total_pieces: 5,
  rows: [
    { part_id: "tile2", color_id: 2, quantity: 1 },
    { part_id: "tile02", color_id: 9, quantity: 1 },
    { part_id: "tile2", color_id: 9, quantity: 1 },
    { part_id: "tile10", color_id: 1, quantity: 2 },
  ],
};

test.each([undefined, {}, { extras: [] }])(
  "without extras (%j), rotations combine and natural part/color ties retain insertion order",
  (options) => {
    expect(buildBuyingList(placements, options)).toEqual(baseline);
  },
);

test("repeated extras combine with placements beyond the per-extra limit and an extra-only print keeps its own row", () => {
  const options = {
    extras: [
      { part_id: "tile02", color_id: 9, quantity: 99_999 },
      { part_id: "tile02", color_id: 9, quantity: 2 },
      { part_id: "tile2pr3", color_id: 2, quantity: 7 },
    ],
  };
  const expected = {
    total_pieces: 100_013,
    rows: [
      { part_id: "tile2", color_id: 2, quantity: 1 },
      { part_id: "tile02", color_id: 9, quantity: 100_002 },
      { part_id: "tile2", color_id: 9, quantity: 1 },
      { part_id: "tile2pr3", color_id: 2, quantity: 7 },
      { part_id: "tile10", color_id: 1, quantity: 2 },
    ],
  };
  expect(buyingListResponseSchema.parse(buildBuyingList(placements, options))).toEqual(expected);
  expect(buildBuyingList(placements, options)).toEqual(expected);
  expect(buildBuyingList(placements)).toEqual(baseline);
});
