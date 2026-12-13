import { expect, test } from "bun:test";
import { type MosaicResponse, seamCoverage } from "@lego-art/shared";
import { blackPhoto, part, photo } from "./generation-test-fixtures";
import { generateMosaic } from "./index";

async function shadedBoards(
  width: number,
  height: number,
  shades: readonly [string, string] = ["7F8183", "858789"],
) {
  const samples = Array.from({ length: width * height }, (unused, index) => {
    const column = Math.floor((index % width) / 32);
    const row = Math.floor(index / (width * 32));
    return (column + row) % 2 === 0 ? shades[0] : shades[1];
  });
  return photo(width, height, samples).png().toBuffer();
}
const tiles = ["646464", "A0A5A9"].flatMap((rgb, color_id) =>
  [1, 2, 4].map((length) =>
    part(`tile-${String(length)}`, [1, length], { rgb, color_id, brick_family: "tiles" }),
  ),
);

function crossed(mosaic: MosaicResponse, start: number, vertical: boolean) {
  return Array.from({ length: 32 }, (unused, offset) => {
    const index = start + offset * (vertical ? mosaic.width : 1);
    const other = index - (vertical ? 1 : mosaic.width);
    return mosaic.cells[index]?.placement_id === mosaic.cells[other]?.placement_id;
  });
}

test("a gently shaded 3×3 grid bridges at least half of every plate pair with distributed crossings", async () => {
  const mosaic = await generateMosaic(
    await shadedBoards(96, 96),
    { width: 96, height: 96, baseplate_size: 32 },
    tiles,
  );
  const starts = [0, 32, 64];
  const boundaries = [32, 64];
  const joints = [
    ...starts.flatMap((row) =>
      boundaries.map((column) => crossed(mosaic, row * 96 + column, true)),
    ),
    ...boundaries.flatMap((row) =>
      starts.map((column) => crossed(mosaic, row * 96 + column, false)),
    ),
  ];
  for (const edges of joints) {
    expect(edges.filter(Boolean).length).toBeGreaterThanOrEqual(16);
    for (const start of [0, 8, 16, 24]) {
      expect(edges.slice(start, start + 8)).toContain(true);
    }
  }
});

test("a capped painted build reinforces the compatible joint and fills the opposing tile-to-brick joint", async () => {
  const row = "1".repeat(64) + "3".repeat(32);
  const mosaic = await generateMosaic(
    await shadedBoards(96, 32),
    {
      width: 96,
      height: 32,
      baseplate_size: 32,
      max_copies_per_part: 1024,
      piece_type_mask: { width: 96, height: 32, cells: row.repeat(32) },
    },
    [...tiles, part("brick", [1, 1], { brick_family: "bricks" })],
  );
  expect(crossed(mosaic, 32, true).filter(Boolean).length).toBeGreaterThanOrEqual(16);
  expect(crossed(mosaic, 64, true)).not.toContain(true);
  expect(mosaic.cells.map((cell) => cell.p === "brick")).toEqual(
    row
      .repeat(32)
      .split("")
      .map((mark) => mark === "3"),
  );
  expect(mosaic.placements.filter((placed) => placed.p === "brick")).toHaveLength(1024);
});

test("a faintly shaded 3×3 build with only white 1×2 tiles bridges half of every joint at the original piece count", async () => {
  const mosaic = await generateMosaic(
    await shadedBoards(96, 96, ["818385", "838587"]),
    { width: 96, height: 96, baseplate_size: 32 },
    [part("3069b", [1, 2], { color_id: 15, rgb: "F4F4F4" })],
  );
  expect(mosaic.piece_count).toBe(4608);
  expect(seamCoverage(mosaic)).toMatchObject({ belowTarget: 0, total: 12 });
});

function cutaway(id: string) {
  return part(id, [1, 2], {
    shape_profile: {
      outline: [
        [0, 0],
        [1, 0],
        [0, 2],
      ],
      holes: [],
      studs: [],
      surface: "flat",
      slope_axis: null,
      low_height_ldu: null,
    },
  });
}
test("an identical-looking cutaway keeps single-board ordering while the solid tile connects two boards", async () => {
  const entries = [cutaway("a"), part("b", [1, 2])];
  const bytes = await blackPhoto();
  const options = { width: 32, height: 32, baseplate_rgb: "000000", baseplate_size: 32 as const };
  const single = await generateMosaic(bytes, options, entries);
  expect(new Set(single.placements.map((p) => p.p))).toEqual(new Set(["a"]));
  const joined = await generateMosaic(bytes, { ...options, width: 64 }, entries);
  expect(seamCoverage(joined)?.weakest).toBeGreaterThanOrEqual(16);
});

test("when the closest solid identity runs out, another matching tile can finish the joint", async () => {
  const entries = [
    ...Array.from({ length: 128 }, (unused, index) => cutaway(`cut-${String(index)}`)),
    part("solid-a", [1, 2]),
    part("solid-b", [1, 2]),
  ];
  const joined = await generateMosaic(
    await blackPhoto(),
    { width: 64, height: 32, baseplate_size: 32, baseplate_rgb: "000000", max_copies_per_part: 8 },
    entries,
  );
  expect(seamCoverage(joined)?.weakest).toBe(16);
  for (const id of ["solid-a", "solid-b"]) {
    expect(joined.placements.filter((p) => p.p === id)).toHaveLength(8);
  }
});

test("fewer pieces retains bridges when a cheaper layout of aligned squares would disconnect the plates", async () => {
  const mosaic = await generateMosaic(
    await blackPhoto(),
    { width: 64, height: 32, baseplate_size: 32, fill_strategy: "fewer_pieces" },
    [part("single", [1, 1]), part("square", [2, 2], { rgb: "080808" })],
  );
  expect(seamCoverage(mosaic)?.weakest).toBeGreaterThan(0);
  expect(mosaic.piece_count).toBeGreaterThan(512);
});

test("fewer pieces accepts lower coverage when the cheaper layout still connects the plates", async () => {
  const bytes = await blackPhoto();
  const entries = [
    part("tile-single", [1, 1], { brick_family: "tiles" }),
    part("tile-square", [2, 2], { brick_family: "tiles", rgb: "080808" }),
    part("brick-single", [1, 1], { brick_family: "bricks" }),
    part("brick-long", [1, 3], { brick_family: "bricks" }),
  ];
  const options = {
    width: 64,
    height: 32,
    baseplate_size: 32 as const,
    piece_type_mask: { width: 64, height: 32, cells: "1".repeat(64 * 30) + "3".repeat(64 * 2) },
  };
  const balanced = await generateMosaic(bytes, options, entries);
  const cheaper = await generateMosaic(
    bytes,
    { ...options, fill_strategy: "fewer_pieces" },
    entries,
  );
  const bridges = crossed(cheaper, 32, true).filter(Boolean).length;
  expect(cheaper.piece_count).toBeLessThan(balanced.piece_count);
  expect(bridges).toBeGreaterThan(0);
  expect(bridges).toBeLessThan(crossed(balanced, 32, true).filter(Boolean).length);
});
