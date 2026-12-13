import { describe, expect, it } from "vitest";
import type { MosaicPlacement, MosaicResponse } from "../lib/mosaic-types";
import {
  type GuideStep,
  guideDisplayOrder,
  guideInventory,
  planBuildGuide,
  planBuildGuideBook,
  plateNames,
} from "./build-guide-plan";
const mosaic = (): MosaicResponse => {
  const placements = Array.from({ length: 8 }, (_, index) => ({
    id: `piece${index}`,
    p: "2445",
    c: 15,
    x: (index % 4) * 12,
    y: Math.floor(index / 4) * 2,
    width: 12,
    height: 2,
    rotation: 0 as const,
    z: 0,
    height_ldu: 8,
    top_connection: "stud" as const,
  }));
  return {
    id: "guide-test",
    width: 48,
    height: 4,
    baseplate_size: 32,
    baseplate_rgb: "FFFFFF",
    render_revision: "1",
    asset_base_url: "",
    piece_count: placements.length,
    placements,
    cells: Array.from({ length: 192 }, (_, index) => {
      const piece =
        placements[
          Math.floor(index / 48 / 2) * 4 + Math.floor((index % 48) / 12)
        ];
      return { p: piece.p, c: piece.c, placement_id: piece.id };
    }),
    catalog_entries: [],
  };
};
describe("printable guide planning", () => {
  it("starts with the owner of a non-anchor stud and places every physical piece once without mutating the build", () => {
    const source = mosaic(),
      original = structuredClone(source);
    const steps = planBuildGuide(source, { x: 35, y: 3 });
    expect(steps[0].pieces[0].id).toBe("piece6");
    expect(
      steps.flatMap((step) => step.pieces.map((piece) => piece.id)).sort(),
    ).toEqual(source.placements.map((piece) => piece.id).sort());
    expect(guideInventory(steps.flatMap((step) => step.pieces))).toEqual([
      { key: "2445:15", part: "2445", color: 15, quantity: 8 },
    ]);
    expect(planBuildGuide(source, { x: 35, y: 3 })).toEqual(steps);
    expect(source).toEqual(original);
  });
  it("keeps seam-spanning pieces intact and identifies all affected plates", () => {
    const source = mosaic();
    expect(plateNames(source.placements[2], 32)).toEqual(["A1", "A2"]);
    const steps = planBuildGuide(source, { x: 33, y: 1 });
    expect(steps[0].plates).toContain("A2");
    expect(steps[0].pieces[0].width).toBe(12);
  });
  it("rejects an invalid starting point rather than choosing an unrelated part", () => {
    expect(() => planBuildGuide(mosaic(), { x: 48, y: 0 })).toThrow(
      "starting stud",
    );
  });
  it("reconciles colors and rotations across a multi-row baseplate seam", () => {
    const source = mosaic();
    source.placements[0] = {
      ...source.placements[0],
      p: "printed",
      c: 4,
      rotation: 180,
    };
    source.placements[1] = {
      ...source.placements[1],
      p: "printed",
      c: 4,
      rotation: 90,
    };
    source.placements[2] = { ...source.placements[2], p: "printed", c: 15 };
    expect(guideInventory(source.placements)).toEqual([
      { key: "2445:15", part: "2445", color: 15, quantity: 5 },
      { key: "printed:4", part: "printed", color: 4, quantity: 2 },
      { key: "printed:15", part: "printed", color: 15, quantity: 1 },
    ]);
    expect(plateNames({ x: 30, y: 31, width: 12, height: 2 }, 32)).toEqual([
      "A1",
      "A2",
      "B1",
      "B2",
    ]);
  });
  it("groups PDF parts by hue family, lightness and ID, then by footprint, normalized dimensions and natural part number", () => {
    const sample = mosaic().placements[0];
    const piece = (p: string, c: number, width: number, height: number) => ({
      ...sample,
      p,
      c,
      width,
      height,
    });
    const pieces = [
      piece("2", 4, 1, 1),
      piece("4", 6, 1, 1),
      piece("4", 70, 1, 1),
      piece("4", 86, 1, 1),
      piece("4", 308, 1, 1),
      piece("1", 15, 2, 2),
      piece("tile10", 15, 4, 1),
      piece("tile2", 15, 1, 4),
      piece("tile2", 15, 4, 1),
      piece("8", 15, 1, 2),
      piece("3", 91, 1, 1),
      piece("5", 57, 1, 1),
      piece("6", 60, 1, 1),
    ];
    const catalog = [
      { color_id: 15, color_name: "Blue" },
      { color_id: 91, color_name: "Blue" },
      { color_id: 4, color_name: "Red" },
      { color_id: 60, color_name: " " },
      { color_id: 6, color_name: "Brown", rgb: "583927" },
      { color_id: 70, color_name: "Reddish Brown", rgb: "582A12" },
      { color_id: 86, color_name: "Light Brown", rgb: "7C503A" },
      { color_id: 308, color_name: "Dark Brown", rgb: "352100" },
    ];
    const rows = guideInventory(pieces, guideDisplayOrder(pieces, catalog));
    expect(rows.map(({ key, quantity }) => [key, quantity])).toEqual([
      ["4:86", 1],
      ["4:6", 1],
      ["4:70", 1],
      ["4:308", 1],
      ["2:4", 1],
      ["8:15", 1],
      ["tile2:15", 2],
      ["tile10:15", 1],
      ["1:15", 1],
      ["3:91", 1],
      ["5:57", 1],
      ["6:60", 1],
    ]);
  });
});

const rectangularMosaic = (
  width: number,
  height: number,
  size: 32 | 48 = 32,
  special: MosaicPlacement[] = [],
): MosaicResponse => {
  const source = mosaic();
  const owners = new Map<number, MosaicPlacement>();
  const placements = [...special];
  for (const piece of special)
    for (let y = piece.y; y < piece.y + piece.height; y++)
      for (let x = piece.x; x < piece.x + piece.width; x++)
        owners.set(y * width + x, piece);
  for (let cell = 0; cell < width * height; cell++) {
    if (owners.has(cell)) continue;
    const piece = {
      ...source.placements[0],
      id: `p${cell}`,
      x: cell % width,
      y: Math.floor(cell / width),
      width: 1,
      height: 1,
    };
    placements.push(piece);
    owners.set(cell, piece);
  }
  return {
    ...source,
    width,
    height,
    baseplate_size: size,
    placements,
    piece_count: placements.length,
    cells: Array.from({ length: width * height }, (_, cell) => {
      const piece = owners.get(cell)!;
      return { p: piece.p, c: piece.c, placement_id: piece.id };
    }),
  };
};
function expectConnectedGuide(source: MosaicResponse, steps: GuideStep[]) {
  const installed = new Set<string>();
  const counts = new Map<string, number>();
  for (const { placement_id } of source.cells)
    counts.set(placement_id, (counts.get(placement_id) ?? 0) + 1);
  const owner = (x: number, y: number) =>
    x >= 0 && x < source.width && y >= 0 && y < source.height
      ? source.cells[y * source.width + x].placement_id
      : "";
  for (const step of steps) {
    const current = new Set<string>();
    for (const piece of step.pieces) {
      const adjacent: string[] = [];
      for (let x = piece.x; x < piece.x + piece.width; x++)
        adjacent.push(owner(x, piece.y - 1), owner(x, piece.y + piece.height));
      for (let y = piece.y; y < piece.y + piece.height; y++)
        adjacent.push(owner(piece.x - 1, y), owner(piece.x + piece.width, y));
      if (installed.size) {
        const preceding = current.size ? current : installed;
        expect(
          adjacent.some((id) => preceding.has(id)),
          `attachment for ${piece.id}`,
        ).toBe(true);
      }
      expect(installed.has(piece.id)).toBe(false);
      current.add(piece.id);
      installed.add(piece.id);
    }
    expect(current.size).toBeLessThanOrEqual(64);
    const studs = step.pieces.reduce(
      (sum, piece) => sum + counts.get(piece.id)!,
      0,
    );
    if (current.size > 1) {
      expect(studs).toBeLessThanOrEqual(192);
      expect(studs + 2 * current.size).toBeLessThanOrEqual(216);
    }
    expect(guideInventory(step.pieces).length).toBeLessThanOrEqual(6);
  }
  expect(installed.size).toBe(source.placements.length);
}

const cooperative = { yieldControl: async () => {} };

describe("bounded build-guide books", () => {
  it("plans a historical 48×48 build without a saved plate size on one plate", async () => {
    const source = { ...rectangularMosaic(48, 48), baseplate_size: null };
    const book = await planBuildGuideBook(
      source,
      { x: 47, y: 47 },
      cooperative,
    );
    expect(book.windows.map((window) => window.plates)).toEqual([["A1"]]);
  });

  it("fills 64-piece trays across two vertically adjacent plates in one destination", async () => {
    const source = rectangularMosaic(32, 64);
    const start = { x: 16, y: 16 };
    const book = await planBuildGuideBook(source, start, cooperative);
    expect(book.windows).toHaveLength(1);
    expect(book.steps).toHaveLength(32);
    expect(book.steps.every((step) => step.pieces.length === 64)).toBe(true);
    expect(book.steps[0].pieces[0].id).toBe("p528");
    expectConnectedGuide(source, book.steps);
  });

  it.each([
    { columns: 4, rows: 3, w: 4, h: 4, steps: 1 }, // 192 studs plus 24 pickup units
    { columns: 2, rows: 4, w: 10, h: 2, steps: 1 }, // 160 studs, eight pickups
    { columns: 10, rows: 16, w: 1, h: 1, steps: 3 }, // same area, 160 pickups
    { columns: 2, rows: 5, w: 10, h: 2, steps: 2 }, // 200 studs
    { columns: 4, rows: 8, w: 5, h: 1, steps: 2 }, // 160 studs + 32 pickups
  ])(
    "divides $columns×$rows pieces of size $w×$h into $steps physical workloads",
    async ({ columns, rows, w, h, steps }) => {
      const pieces = Array.from({ length: columns * rows }, (_, i) => ({
        ...mosaic().placements[0],
        id: String(i),
        x: (i % columns) * w,
        y: Math.floor(i / columns) * h,
        width: w,
        height: h,
      }));
      const source = rectangularMosaic(columns * w, rows * h, 32, pieces);
      const book = await planBuildGuideBook(
        source,
        { x: w - 1, y: h - 1 },
        cooperative,
      );
      expect(book.steps).toHaveLength(steps);
      expectConnectedGuide(source, book.steps);
    },
  );

  it("splits mixed footprints when pickups put a 192-stud field over the combined limit", async () => {
    const plates = Array.from({ length: 11 }, (_, i) => ({
      ...mosaic().placements[0],
      id: `plate${i}`,
      x: (i % 4) * 4,
      y: Math.floor(i / 4) * 4,
      width: 4,
      height: 4,
    }));
    // Eleven 4×4 plates plus sixteen 1×1 pieces cover a 16×12 field.
    const source = rectangularMosaic(16, 12, 32, plates);
    const book = await planBuildGuideBook(source, { x: 0, y: 0 }, cooperative);
    expect(book.steps).toHaveLength(2);
    expectConnectedGuide(source, book.steps);
  });

  it("keeps an indivisible 210-stud placement alone and starts adjacent work on a new page", async () => {
    const large = {
      ...mosaic().placements[0],
      id: "large",
      x: 0,
      y: 0,
      width: 14,
      height: 15,
    };
    const source = rectangularMosaic(15, 15, 32, [large]);
    const book = await planBuildGuideBook(source, { x: 4, y: 3 }, cooperative);
    expect(book.steps.map((step) => step.pieces.length)).toEqual([1, 15]);
    expect(book.steps[0].pieces[0]).toEqual(large);
    expectConnectedGuide(source, book.steps);
  });

  it("chooses the equal-page orientation with fewer tiny trays around a whole 32×32 placement", async () => {
    const shapes = [
      [0, 0, 32, 32],
      [32, 0, 1, 32],
      [33, 0, 1, 32],
      [0, 32, 32, 1],
    ];
    const special = shapes.map(([x, y, width, height], i) => ({
      ...mosaic().placements[0],
      id: `tile${i}`,
      x,
      y,
      width,
      height,
    }));
    const source = rectangularMosaic(34, 33, 32, special);
    const book = await planBuildGuideBook(source, { x: 0, y: 0 }, cooperative);
    expect(book.windows).toHaveLength(2);
    expect(book.steps.map((step) => step.pieces.length)).toEqual([1, 1, 4]);
    expectConnectedGuide(source, book.steps);
  });

  it("shares a strip's 65 single studs between two connected trays above the lower target", async () => {
    const source = rectangularMosaic(65, 1, 48);
    const book = await planBuildGuideBook(source, { x: 32, y: 0 }, cooperative);
    expect(book.steps).toHaveLength(2);
    expect(
      Math.min(...book.steps.map((step) => step.pieces.length)),
    ).toBeGreaterThanOrEqual(16);
    expect(book.steps[0].pieces[0].x).toBe(32);
    expectConnectedGuide(source, book.steps);
  });

  it("keeps the selected non-anchor owner first and changes destinations with the origin", async () => {
    const source = mosaic(),
      original = structuredClone(source);
    const selected = await planBuildGuideBook(
      source,
      { x: 35, y: 3 },
      cooperative,
    );
    expect(selected.steps[0].pieces[0].id).toBe("piece6");
    expect(selected.windows[0].pieces[0].id).toBe("piece6");
    expect(
      await planBuildGuideBook(source, { x: 35, y: 3 }, cooperative),
    ).toEqual(selected);
    expect(source).toEqual(original);
    const wide = rectangularMosaic(128, 4);
    const left = await planBuildGuideBook(wide, { x: 0, y: 0 }, cooperative);
    const right = await planBuildGuideBook(wide, { x: 127, y: 3 }, cooperative);
    expect(left.windows.map((window) => window.plates)).toEqual([
      ["A1", "A2"],
      ["A3", "A4"],
    ]);
    expect(right.windows.map((window) => window.plates)).toEqual([
      ["A3", "A4"],
      ["A1", "A2"],
    ]);
    expect(right.steps[0].pieces[0].id).toBe("p511");
  });

  it("retains real full foundations for odd partial edges and exactly reconciles all destinations", async () => {
    const source = rectangularMosaic(70, 40);
    const book = await planBuildGuideBook(
      source,
      { x: 16, y: 16 },
      cooperative,
    );
    expect(book.windows).toHaveLength(3);
    const edge = book.windows.find((window) => window.plates.includes("B3"))!;
    expect(edge.region.x + edge.region.width).toBe(96);
    expect(edge.region.y + edge.region.height).toBe(64);
    const ids = book.steps.flatMap((step) =>
      step.pieces.map((piece) => piece.id),
    );
    expect(ids).toHaveLength(2800);
    expect(new Set(ids).size).toBe(2800);
    expect(book.windows.flatMap((window) => window.pieces)).toHaveLength(2800);
    expect(
      guideInventory(book.windows.flatMap((window) => window.pieces)),
    ).toEqual([{ key: "2445:15", part: "2445", color: 15, quantity: 2800 }]);
    const entered = book.steps
      .map((step) => step.windowId)
      .filter((id, index, ids) => index === 0 || id !== ids[index - 1]);
    expect(entered).toEqual(book.windows.map((window) => window.id));
    for (const window of book.windows) {
      expect(window.plates.length).toBeLessThanOrEqual(2);
      for (const piece of window.pieces) {
        expect(piece.x).toBeGreaterThanOrEqual(window.region.x);
        expect(piece.y).toBeGreaterThanOrEqual(window.region.y);
        expect(piece.x + piece.width).toBeLessThanOrEqual(
          window.region.x + window.region.width,
        );
        expect(piece.y + piece.height).toBeLessThanOrEqual(
          window.region.y + window.region.height,
        );
      }
    }
  });

  it("uses a vertical 48-stud pair when the selected whole placement crosses that seam", async () => {
    const piece = {
      ...mosaic().placements[0],
      id: "vertical",
      x: 4,
      y: 44,
      width: 2,
      height: 12,
      rotation: 90 as const,
    };
    const source = rectangularMosaic(48, 96, 48, [piece]);
    const book = await planBuildGuideBook(source, { x: 5, y: 50 }, cooperative);
    expect(book.windows[0]).toMatchObject({
      plates: ["A1", "B1"],
      region: { x: 0, y: 0, width: 48, height: 96 },
    });
    expect(book.steps[0].pieces[0]).toEqual(piece);
    expect(
      book.steps
        .flatMap((step) => step.pieces)
        .filter((candidate) => candidate.id === "vertical"),
    ).toHaveLength(1);
  });

  it("revises overlapping windows for long seam pieces while counting repeated context only once", async () => {
    const piece = {
      ...mosaic().placements[0],
      id: "seam",
      x: 60,
      y: 0,
      width: 12,
      height: 2,
    };
    const source = rectangularMosaic(96, 4, 32, [piece]);
    const book = await planBuildGuideBook(source, { x: 0, y: 0 }, cooperative);
    expect(book.windows.map((window) => window.plates)).toEqual([
      ["A1", "A2"],
      ["A2", "A3"],
    ]);
    const repeated = book.windows[1].context.filter((candidate) =>
      book.windows[0].pieces.some((built) => built.id === candidate.id),
    );
    expect(repeated.length).toBeGreaterThan(0);
    expect(book.windows[1].pieces).toContainEqual(piece);
    expect(book.windows[0].pieces).not.toContainEqual(piece);
    expect(book.windows[1].context).toContainEqual(piece);
    expect(book.steps.flatMap((step) => step.pieces)).toHaveLength(
      source.piece_count,
    );
    expect(
      book.windows
        .flatMap((window) => window.pieces)
        .filter((candidate) => candidate.id === piece.id),
    ).toHaveLength(1);
  });

  it("installs the whole junction piece once with four-plate context and continues on adjacent work", async () => {
    const piece = {
      ...mosaic().placements[0],
      id: "junction",
      x: 31,
      y: 31,
      width: 2,
      height: 2,
    };
    const source = rectangularMosaic(33, 33, 32, [piece]);
    const book = await planBuildGuideBook(source, { x: 0, y: 0 }, cooperative);
    const junction = book.windows.find((window) =>
      window.pieces.includes(piece),
    );
    expect(junction).toMatchObject({
      plates: ["A1", "A2", "B1", "B2"],
      region: { x: 0, y: 0, width: 64, height: 64 },
      pieces: [piece],
    });
    expect(book.steps.filter((step) => step.windowId === junction!.id)).toEqual(
      [
        {
          windowId: junction!.id,
          pieces: [piece],
          region: { x: 31, y: 31, width: 2, height: 2 },
          plates: junction!.plates,
        },
      ],
    );
    expectConnectedGuide(source, book.steps);
  });

  it("rejects a whole piece spanning three plates along one axis", async () => {
    const piece = {
      ...mosaic().placements[0],
      id: "unsupported",
      x: 30,
      y: 0,
      width: 36,
      height: 1,
    };
    const source = rectangularMosaic(96, 1, 32, [piece]);
    await expect(
      planBuildGuideBook(source, { x: 30, y: 0 }, cooperative),
    ).rejects.toThrow("three or more baseplates along one axis");
  });

  it("keeps rotations and repetitions together and starts the seventh physical type on a new step", async () => {
    const variants = [
      ["3070b", 15, 1],
      ["3070b", 4, 1],
      ["3070bpr01", 15, 1],
      ["3070bpr02", 15, 1],
      ["3024", 15, 1],
      ["3069b", 15, 2],
      ["3070b", 15, 1],
      ["3069b", 15, 2],
      ["3005", 15, 1],
      ["3005", 15, 1],
      ["3005", 15, 1],
      ["3005", 15, 1],
    ] as const;
    let x = 0;
    const pieces = variants.map(([p, c, width], i) => {
      const piece = {
        ...mosaic().placements[0],
        p,
        c,
        width,
        height: 1,
        id: String(i),
        x,
        y: 0,
        rotation: i === 7 ? (180 as const) : (0 as const),
      };
      x += width;
      return piece;
    });
    const source = rectangularMosaic(x, 1, 32, pieces);
    const start = { x: 0, y: 0 };
    const book = await planBuildGuideBook(source, start, cooperative);
    for (const steps of [planBuildGuide(source, start), book.steps]) {
      expect(steps.map((step) => step.pieces.map((piece) => piece.id))).toEqual(
        [
          ["0", "1", "2", "3", "4", "5", "6", "7"],
          ["8", "9", "10", "11"],
        ],
      );
      expect(
        guideInventory(steps[0].pieces).map((row) => [row.key, row.quantity]),
      ).toEqual([
        ["3024:15", 1],
        ["3069b:15", 2],
        ["3070b:4", 1],
        ["3070b:15", 2],
        ["3070bpr01:15", 1],
        ["3070bpr02:15", 1],
      ]);
    }
  });

  it.each([
    [12, 1, 2],
    [1, 12, 2],
    [17, 1, 3],
    [1, 17, 3],
  ])(
    "fits a %i×%i strip of distinct pieces into %i trays from every starting stud",
    async (width, height, trays) => {
      const source = rectangularMosaic(width, height);
      for (const [i, piece] of source.placements.entries()) {
        piece.c = i;
        source.cells[i].c = i;
      }
      for (const i of source.placements.keys()) {
        const start = { x: i % width, y: Math.floor(i / width) };
        const book = await planBuildGuideBook(source, start, cooperative);
        expect(book.steps, `start ${i}`).toHaveLength(trays);
        expect(book.steps[0].pieces[0].id).toBe(`p${i}`);
        expectConnectedGuide(source, book.steps);
      }
    },
  );

  it.each([
    { width: 12, colors: [0, 1, 2, 3, 4, 5, 0, 1, 2, 3, 4, 6] },
    { width: 8, colors: [0, 1, 2, 3, 4, 5, 6, 7] },
  ])(
    "gives each tray at least four pieces on a $width-stud strip",
    async ({ colors }) => {
      const source = rectangularMosaic(colors.length, 1);
      for (const [i, piece] of source.placements.entries()) {
        piece.c = colors[i];
        source.cells[i].c = colors[i];
      }
      const book = await planBuildGuideBook(
        source,
        { x: 0, y: 0 },
        cooperative,
      );
      expect(book.steps).toHaveLength(2);
      expect(book.steps.every((step) => step.pieces.length >= 4)).toBe(true);
      expect(book.steps[0].pieces[0].id).toBe("p0");
      expectConnectedGuide(source, book.steps);
    },
  );

  it("fits a two-stud strip with nineteen printed designs into four connected trays from an interior start", async () => {
    const source = rectangularMosaic(2, 11);
    for (const [i, piece] of source.placements.entries()) {
      piece.p = `3070bpr${i % 19}`;
      source.cells[i].p = piece.p;
    }
    const book = await planBuildGuideBook(source, { x: 1, y: 9 }, cooperative);
    expect(book.steps).toHaveLength(4);
    expect(book.steps[0].pieces[0].id).toBe("p19");
    expectConnectedGuide(source, book.steps);
  });

  it.each([
    { width: 10, height: 8, x: 6, y: 4, maxSteps: 2 },
    { width: 16, height: 12, x: 8, y: 6, maxSteps: 4 },
  ])(
    "builds a three-color L in a $width×$height field without leaving a cleanup tray",
    async ({ width, height, x, y, maxSteps }) => {
      const source = rectangularMosaic(width, height);
      // Five colors near the starting edge, then three new colors in an interior L.
      const spots = [
        [1, 0],
        [2, 0],
        [3, 0],
        [4, 0],
        [5, 0],
        [x, y],
        [x + 1, y],
        [x, y + 1],
      ];
      for (const [i, piece] of source.placements.entries()) {
        piece.c =
          1 + spots.findIndex(([x, y]) => piece.x === x && piece.y === y);
        source.cells[i].c = piece.c;
      }
      const book = await planBuildGuideBook(
        source,
        { x: 0, y: 0 },
        cooperative,
      );
      expect(book.steps.length).toBeLessThanOrEqual(maxSteps);
      expect(book.steps.every((step) => step.pieces.length >= 16)).toBe(true);
      expectConnectedGuide(source, book.steps);
      const last = book.steps.at(-1)!.pieces;
      for (const [x, y] of spots.slice(-3)) {
        const step = book.steps.find((tray) =>
          tray.pieces.some((piece) => piece.x === x && piece.y === y),
        );
        expect(step?.pieces.length).toBeGreaterThan(3);
      }
      expect(
        last.some(
          (piece) =>
            piece.x === 0 ||
            piece.y === 0 ||
            piece.x === source.width - 1 ||
            piece.y === source.height - 1,
        ),
      ).toBe(true);
    },
  );

  it.each([
    { size: 8, maxSteps: 2 },
    { size: 12, maxSteps: 4 },
  ])(
    "shares neighboring pieces with a singleton surrounded by six repeating colors in a $size×$size field",
    async ({ size, maxSteps }) => {
      const source = rectangularMosaic(size, size);
      for (const [i, piece] of source.placements.entries()) {
        piece.c =
          piece.x === size / 2 && piece.y === size / 2
            ? 7
            : (piece.x + piece.y) % 6;
        source.cells[i].c = piece.c;
      }
      const book = await planBuildGuideBook(
        source,
        { x: 0, y: 0 },
        cooperative,
      );
      expect(book.steps.length).toBeLessThanOrEqual(maxSteps);
      expect(book.steps.every((step) => step.pieces.length >= 16)).toBe(true);
      expectConnectedGuide(source, book.steps);
    },
  );

  it("attaches every new step to installed work and grows each batch across shared stud edges", async () => {
    const source = rectangularMosaic(65, 12);
    for (const [i, piece] of source.placements.entries()) {
      piece.c = (piece.x + piece.y * 3) % 11;
      source.cells[i].c = piece.c;
    }
    const book = await planBuildGuideBook(source, { x: 33, y: 5 }, cooperative);
    expectConnectedGuide(source, book.steps);
  });

  it("rejects malformed ownership and duplicate IDs before exposing incomplete work", async () => {
    const missing = mosaic();
    missing.cells[0].placement_id = "absent";
    await expect(
      planBuildGuideBook(missing, { x: 1, y: 1 }, cooperative),
    ).rejects.toThrow("disconnected or missing placements");
    const duplicate = mosaic();
    duplicate.placements[1].id = duplicate.placements[0].id;
    await expect(
      planBuildGuideBook(duplicate, { x: 0, y: 0 }, cooperative),
    ).rejects.toThrow("invalid or duplicate placements");
  });

  it("honors cancellation before indexing and during cooperative planning", async () => {
    const source = rectangularMosaic(70, 40),
      controller = new AbortController();
    const reason = new Error("cancelled planning");
    controller.abort(reason);
    await expect(
      planBuildGuideBook(source, { x: 0, y: 0 }, { signal: controller.signal }),
    ).rejects.toBe(reason);
    const during = new AbortController();
    let yields = 0;
    await expect(
      planBuildGuideBook(
        source,
        { x: 0, y: 0 },
        {
          signal: during.signal,
          yieldControl: async () => {
            if (++yields === 3) during.abort(reason);
          },
        },
      ),
    ).rejects.toBe(reason);
    expect(yields).toBe(3);
  });

  it("yields the event loop by default so an external cancellation interrupts planning", async () => {
    const source = rectangularMosaic(144, 144, 48),
      controller = new AbortController();
    const pending = planBuildGuideBook(
      source,
      { x: 0, y: 0 },
      { signal: controller.signal },
    );
    const reason = new Error("cancel from event loop");
    await new Promise<void>((resolve) =>
      setTimeout(() => {
        controller.abort(reason);
        resolve();
      }, 0),
    );
    await expect(pending).rejects.toBe(reason);
  });
});
