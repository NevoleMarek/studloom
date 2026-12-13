import { describe, expect, it } from "vitest";
import type {
  MosaicPlacement,
  PieceShapeProfile,
  TileCatalogEntry,
} from "../lib/mosaic-types";
import {
  currentPieceContour,
  fitGuideThumbnail,
  inventoryPages,
} from "./build-guide-graphics";
import type { Edge } from "./isometric-geometry";

const piece: MosaicPlacement = {
  id: "piece",
  p: "plain",
  c: 15,
  x: 0,
  y: 0,
  width: 1,
  height: 1,
  rotation: 0,
  z: 0,
  height_ldu: 8,
  top_connection: "flat",
};
const catalog = (profile?: PieceShapeProfile) =>
  new Map<string, TileCatalogEntry>([
    [
      "plain:15",
      {
        part_id: "plain",
        color_id: 15,
        shape_profile: profile,
      } as TileCatalogEntry,
    ],
  ]);
const perimeter = (edges: Edge[]) =>
  edges.reduce((total, [a, b]) => total + Math.hypot(b.x - a.x, b.y - a.y), 0);
/** Tests physical boundary locations independently of edge ordering or subdivision. */
function containsBoundary(edges: Edge[], x: number, y: number) {
  return edges.some(([a, b]) => {
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    return (
      length > 1e-8 &&
      Math.abs(
        Math.hypot(x - a.x, y - a.y) + Math.hypot(b.x - x, b.y - y) - length,
      ) < 1e-8
    );
  });
}

describe("current physical-piece contours", () => {
  it.each([2, 1.99999999])(
    "removes only the shared portion of a longer edge at x=%s, within geometry tolerance",
    (edgeX) => {
      const entries = catalog({
        outline: [
          [0, 0],
          [edgeX, 0],
          [edgeX, 2],
          [0, 2],
        ],
        holes: [],
        studs: [],
        surface: "flat",
      });
      entries.set("neighbor:15", {
        part_id: "neighbor",
        color_id: 15,
      } as TileCatalogEntry);
      const edges = currentPieceContour(
        [
          { ...piece, width: 2, height: 2 },
          { ...piece, id: "neighbor", p: "neighbor", x: 2 },
        ],
        entries,
      );
      expect(perimeter(edges)).toBeCloseTo(10);
      expect(containsBoundary(edges, 2, 0.5)).toBe(false);
      expect(containsBoundary(edges, 2, 1.5)).toBe(true);
      expect(containsBoundary(edges, 2.5, 1)).toBe(true);
      expect(containsBoundary(edges, 3, 1.5)).toBe(false);
    },
  );

  it("retains an adjacent corner piece's exposed concave cutaway instead of its collision rectangle", () => {
    const profile: PieceShapeProfile = {
      outline: [
        [0, 0],
        [2, 0],
        [2, 1],
        [1, 1],
        [1, 2],
        [0, 2],
      ],
      holes: [],
      studs: [],
      surface: "flat",
    };
    const entries = catalog(profile);
    entries.set("neighbor:15", {
      part_id: "neighbor",
      color_id: 15,
    } as TileCatalogEntry);
    const edges = currentPieceContour(
      [
        { ...piece, width: 2, height: 2 },
        { ...piece, id: "neighbor", p: "neighbor", x: 2 },
      ],
      entries,
    );
    expect(perimeter(edges)).toBeCloseTo(10);
    expect(containsBoundary(edges, 2, 0.5)).toBe(false);
    expect(containsBoundary(edges, 1.5, 1)).toBe(true);
    expect(containsBoundary(edges, 1, 1.5)).toBe(true);
    expect(containsBoundary(edges, 1.5, 2)).toBe(false);
  });

  it("rotates a real hole and preserves global anchor and elevation on every contour", () => {
    const profile: PieceShapeProfile = {
      outline: [
        [0, 0],
        [4, 0],
        [4, 2],
        [0, 2],
      ],
      holes: [
        [
          [1, 0.5],
          [2, 0.5],
          [2, 1.5],
          [1, 1.5],
        ],
      ],
      studs: [],
      surface: "flat",
    };
    const selected = {
      ...piece,
      x: 10,
      y: 20,
      width: 2,
      height: 4,
      rotation: 90 as const,
      z: 12,
    };
    const edges = currentPieceContour([selected], catalog(profile));
    expect(perimeter(edges)).toBeCloseTo(16);
    expect(containsBoundary(edges, 11, 21)).toBe(true);
    expect(containsBoundary(edges, 11, 22)).toBe(true);
    expect(containsBoundary(edges, 10.5, 21.5)).toBe(true);
    expect(containsBoundary(edges, 11, 21.5)).toBe(false);
    expect(containsBoundary(edges, 10, 23)).toBe(true);
    expect(edges.flat().every((vertex) => Math.abs(vertex.z - 1) < 1e-8)).toBe(
      true,
    );
  });

  it("joins exposed contour ends at actual mixed-height elevations without drawing an internal seam", () => {
    const edges = currentPieceContour(
      [piece, { ...piece, id: "raised", x: 1, z: 4, height_ldu: 24 }],
      catalog(),
    );
    expect(perimeter(edges)).toBeCloseTo(6);
    expect(containsBoundary(edges, 1, 0.5)).toBe(false);
    const connectors = edges.filter(
      ([a, b]) => a.x === b.x && a.y === b.y && a.z !== b.z,
    );
    expect(connectors).toHaveLength(2);
    expect(connectors.map(([a]) => [a.x, a.y]).sort()).toEqual([
      [1, 0],
      [1, 1],
    ]);
    for (const [a, b] of connectors) {
      expect(Math.min(a.z, b.z)).toBeCloseTo(0.4);
      expect(Math.max(a.z, b.z)).toBeCloseTo(1.4);
    }
  });
});

describe("printed inventories", () => {
  it.each(["Parts", "Extra pieces"] as const)(
    "keeps a single %s page through sixty types and omits empty inventories",
    (title) => {
      const rows = Array.from({ length: 60 }, (_, i) => i + 1);
      expect(inventoryPages(title, [])).toEqual([]);
      expect(inventoryPages(title, rows)).toEqual([{ title, rows }]);
    },
  );

  it.each([
    ["Parts", "Part"],
    ["Extra pieces", "Extra pieces"],
  ] as const)(
    "numbers every %s page and preserves the inventory order across full and partial pages",
    (title, section) => {
      const rows = Array.from({ length: 181 }, (_, i) => i + 1);
      const pages = inventoryPages(title, rows);
      expect(pages.map((page) => page.title)).toEqual(
        ["I", "II", "III", "IV"].map((number) => `${section} ${number}`),
      );
      expect(pages.map((page) => page.rows.length)).toEqual([60, 60, 60, 1]);
      expect(pages.flatMap((page) => page.rows)).toEqual(rows);
    },
  );

  it("keeps both tall and wide illustrated parts whole without changing proportions", () => {
    expect(fitGuideThumbnail(0.5, 23, 14)).toEqual({ width: 7, height: 14 });
    expect(fitGuideThumbnail(4, 23, 14)).toEqual({ width: 23, height: 5.75 });
  });
});
