import { describe, expect, it } from "vitest";
import type {
  MosaicPlacement,
  MosaicResponse,
  PieceShapeProfile,
  TileCatalogEntry,
} from "../lib/mosaic-types";
import {
  buildIsometricScene,
  fitIsometric,
  project,
  rasterizeIsometric,
  type Texture,
} from "./isometric-geometry";

const piece: MosaicPlacement = {
  id: "piece",
  p: "part",
  c: 0,
  x: 0,
  y: 0,
  width: 4,
  height: 4,
  rotation: 0,
  z: 0,
  height_ldu: 8,
  top_connection: "flat",
};
function board(placements: MosaicPlacement[], width = 4, height = 4) {
  return {
    width,
    height,
    placements,
    baseplate_rgb: "237841",
    baseplate_size: 32,
  } as MosaicResponse;
}
function entry(profile?: PieceShapeProfile) {
  return {
    part_id: "part",
    color_id: 0,
    rgb: "00FF00",
    shape_profile: profile,
  } as TileCatalogEntry;
}
function render(
  mosaic: MosaicResponse,
  catalogEntry = entry(),
  textures?: Map<string, Texture>,
) {
  const scene = buildIsometricScene(
    mosaic,
    new Map([["part:0", catalogEntry]]),
  );
  const frame = rasterizeIsometric(scene, 720, 560, textures);
  const fit = fitIsometric(scene.bounds, frame.width, frame.height);
  function at(x: number, y: number, z: number) {
    const p = project(x, y, z),
      px = Math.floor(p.x * fit.scale + fit.x),
      py = Math.floor(p.y * fit.scale + fit.y);
    const index = py * frame.width + px;
    return {
      owner: frame.owners[index],
      rgb: [...frame.pixels.slice(index * 4, index * 4 + 3)],
    };
  }
  return { scene, frame, at };
}

describe("isometric physical surfaces", () => {
  it("reuses export buffers without retaining the previous page's pixels or owners", () => {
    const buffers = {
      pixels: new Uint8ClampedArray(120 * 90 * 4),
      owners: new Uint32Array(120 * 90),
      depths: new Float32Array(120 * 90),
    };
    const catalog = new Map([["part:0", entry()]]);
    rasterizeIsometric(
      buildIsometricScene(board([piece]), catalog),
      120,
      90,
      new Map(),
      buffers,
    );
    const scene = buildIsometricScene(board([]), catalog);
    const reused = rasterizeIsometric(scene, 120, 90, new Map(), buffers);
    const fresh = rasterizeIsometric(scene, 120, 90);
    expect(reused.pixels).toBe(buffers.pixels);
    expect(reused.owners).toBe(buffers.owners);
    expect([...reused.pixels]).toEqual([...fresh.pixels]);
    expect([...reused.owners]).toEqual([...fresh.owners]);
  });
  it("reveals baseplate through a real hole and a rotated corner's cutaway", () => {
    const hole = render(
      board([piece]),
      entry({
        outline: [
          [0, 0],
          [4, 0],
          [4, 4],
          [0, 4],
        ],
        holes: [
          [
            [1, 1],
            [3, 1],
            [3, 3],
            [1, 3],
          ],
        ],
        studs: [],
        surface: "flat",
      }),
    );
    expect(hole.at(2, 2, 0).owner).toBe(0);
    expect(hole.at(0.5, 2, 0.4).owner).toBe(1);
    const corner = render(
      board([{ ...piece, width: 2, height: 2, rotation: 90 }], 2, 2),
      entry({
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
      }),
    );
    expect(corner.at(0.3, 1.5, 0).owner).toBe(0);
    expect(corner.at(1.5, 1.5, 0.4).owner).toBe(1);
  });

  it("raises a stud above a printed 1 by 1 body and leaves the same point printed on a flat tile", () => {
    const source = "red-body";
    const catalogEntry = {
      ...entry(),
      artwork: { image_url: source },
    } as TileCatalogEntry;
    const textures = new Map([
      [
        source,
        { width: 1, height: 1, data: new Uint8ClampedArray([255, 0, 0, 255]) },
      ],
    ]);
    const flat = render(
      board([{ ...piece, width: 1, height: 1 }], 1, 1),
      catalogEntry,
      textures,
    );
    const studded = render(
      board([{ ...piece, width: 1, height: 1, top_connection: "stud" }], 1, 1),
      catalogEntry,
      textures,
    );
    // 11.8 LDU high and inside the raised stud's rear rim. The body ends at 8 LDU.
    const stud = studded.at(0.35, 0.35, 0.59).rgb;
    const body = flat.at(0.35, 0.35, 0.59).rgb;
    expect(stud[1]).toBeGreaterThan(150);
    expect(stud[0] + stud[2]).toBe(0);
    expect(body[0]).toBeGreaterThan(150);
    expect(body[1] + body[2]).toBe(0);
  });

  it("gives a 24 LDU brick a taller silhouette than an 8 LDU plate", () => {
    const plate = render(
      board([{ ...piece, width: 1, height: 1, height_ldu: 8 }], 1, 1),
    );
    const brick = render(
      board([{ ...piece, width: 1, height: 1, height_ldu: 24 }], 1, 1),
    );
    // This ray lies above every point of the 8 LDU plate, but hits the brick's top.
    expect(plate.at(0.2, 0.2, 0.9).owner).toBe(0);
    expect(brick.at(0.2, 0.2, 0.9).owner).toBe(1);
  });

  it("shows the round body's physical outline and a ring's visible through-hole", () => {
    const circle = (radius: number): [number, number][] =>
      Array.from({ length: 32 }, (_, i) => [
        2 + radius * Math.cos((i * Math.PI) / 16),
        2 + radius * Math.sin((i * Math.PI) / 16),
      ]);
    const round = render(
      board([piece]),
      entry({ outline: circle(2), holes: [], studs: [], surface: "flat" }),
    );
    expect(round.at(0.15, 0.15, 0).owner).toBe(0);
    expect(round.at(0.6, 2, 0.4).owner).toBe(1);
    const ring = render(
      board([piece]),
      entry({
        outline: circle(2),
        holes: [circle(0.8)],
        studs: [],
        surface: "flat",
      }),
    );
    expect(ring.at(2, 2, 0).owner).toBe(0);
    expect(ring.at(0.6, 2, 0.4).owner).toBe(1);
  });

  it("occludes a large plate with a taller neighbor regardless of placement order", () => {
    const plate = { ...piece, id: "plate", width: 2, height: 2 };
    const brick = {
      ...piece,
      id: "brick",
      x: 2,
      y: 1,
      width: 1,
      height: 2,
      height_ldu: 48,
    };
    for (const placements of [
      [plate, brick],
      [brick, plate],
    ]) {
      const image = render(board(placements));
      const owner = image.at(1.8, 1, 0.4).owner;
      expect(placements[owner - 1].id).toBe("brick");
      const exposed = image.at(0.2, 1.8, 0.4).owner;
      expect(placements[exposed - 1].id).toBe("plate");
    }
  });

  it("projects rotated artwork on the elevated top while keeping side walls the part color", () => {
    const source = "print";
    const catalogEntry = {
      ...entry(),
      artwork: { image_url: source },
    } as TileCatalogEntry;
    const image = render(
      board([{ ...piece, width: 1, height: 2, rotation: 90, z: 8 }], 1, 2),
      catalogEntry,
      new Map([
        [
          source,
          {
            width: 2,
            height: 1,
            data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]),
          },
        ],
      ]),
    );
    const red = image.at(0.5, 0.25, 0.8).rgb;
    expect(red[0]).toBeGreaterThan(150);
    expect(red[1] + red[2]).toBe(0);
    const blue = image.at(0.5, 1.75, 0.8).rgb;
    expect(blue[2]).toBeGreaterThan(150);
    expect(blue[0] + blue[1]).toBe(0);
    const side = image.at(0.5, 2, 0.6).rgb;
    expect(side[1]).toBeGreaterThan(150);
    expect(side[0] + side[2]).toBe(0);
  });

  it.each(["slope", "curved"] as const)(
    "maps a %s print onto its low edge and raised roof using the canonical Y axis",
    (surface) => {
      const source = "roof";
      const profile: PieceShapeProfile = {
        outline: [
          [0, 0],
          [1, 0],
          [1, 2],
          [0, 2],
        ],
        holes: [],
        studs: surface === "slope" ? [[0.5, 1.5]] : [],
        surface,
        slope_axis: "y",
        low_height_ldu: 4,
      };
      const catalogEntry = {
        ...entry(profile),
        artwork: { image_url: source },
      } as TileCatalogEntry;
      const image = render(
        board(
          [{ ...piece, width: 2, height: 1, rotation: 90, height_ldu: 24 }],
          2,
          1,
        ),
        catalogEntry,
        new Map([
          [
            source,
            {
              width: 1,
              height: 2,
              data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]),
            },
          ],
        ]),
      );
      const t = 0.2 / (surface === "slope" ? 1 : 2);
      const z = 0.2 + (surface === "slope" ? t : Math.sqrt(1 - (1 - t) ** 2));
      const low = image.at(1.8, 0.5, z).rgb;
      expect(low[0]).toBeGreaterThan(100);
      expect(low[1] + low[2]).toBe(0);
      expect(image.at(0.1, 0.5, 1.2).owner).toBe(1);
    },
  );

  it.each([
    [96, 144],
    [144, 144],
  ])(
    "fits the entire %i by %i board including raised studs and height padding",
    (width, height) => {
      const scene = buildIsometricScene(
        board(
          [
            {
              ...piece,
              x: 0,
              y: 0,
              width: 1,
              height: 1,
              z: 24,
              height_ldu: 48,
              top_connection: "stud",
            },
          ],
          width,
          height,
        ),
        new Map(),
      );
      for (const viewport of [
        [360, 480],
        [1200, 650],
      ]) {
        const fit = fitIsometric(scene.bounds, viewport[0], viewport[1]);
        for (const instance of scene.instances)
          for (const face of instance.mesh.faces)
            for (const vertex of face.vertices) {
              const p = project(vertex.x, vertex.y, vertex.z);
              const x = (p.x + instance.x) * fit.scale + fit.x,
                y = (p.y + instance.y) * fit.scale + fit.y;
              expect(x).toBeGreaterThan(0);
              expect(x).toBeLessThan(viewport[0]);
              expect(y).toBeGreaterThan(0);
              expect(y).toBeLessThan(viewport[1]);
            }
      }
      expect(scene.bounds.minY).toBeLessThan(-3.6);
    },
  );
});

describe("guide projection and incremental raster rendering", () => {
  it("preserves the default isometric camera and keeps guide columns horizontal at 22.5 degrees from overhead", () => {
    const regular = project(2, 1, 0.4);
    expect(regular).toEqual(project(2, 1, 0.4, "isometric"));
    expect(regular.x).toBeCloseTo(Math.sqrt(3) / 2);
    expect(regular.y).toBeCloseTo(1.1);
    expect(regular.depth).toBeCloseTo(3.4);
    const origin = project(0, 0, 0, "guide");
    const column = project(3, 0, 0, "guide");
    const row = project(0, 1, 0, "guide");
    const elevated = project(0, 0, 1, "guide");
    expect(column.x - origin.x).toBe(3);
    expect(column.y).toBe(origin.y);
    expect(row.x).toBe(origin.x);
    const angle = (22.5 * Math.PI) / 180;
    expect(row.y).toBeCloseTo(Math.cos(angle), 10);
    expect(row.depth).toBeCloseTo(Math.sin(angle), 10);
    expect(elevated.x).toBe(origin.x);
    expect(elevated.y).toBeCloseTo(-Math.sin(angle), 10);
    expect(elevated.depth).toBeCloseTo(Math.cos(angle), 10);
  });

  it.each(["guide", "isometric"] as const)(
    "shows the offset stud and joint on black plates in the %s print view",
    (projection) => {
      const plate = {
        ...piece,
        width: 2,
        height: 1,
        top_connection: "stud" as const,
      };
      const scene = buildIsometricScene(
        board([plate, { ...plate, id: "neighbor", x: 2 }], 4, 1),
        new Map([
          [
            "part:0",
            {
              ...entry({
                outline: [
                  [0, 0],
                  [2, 0],
                  [2, 1],
                  [0, 1],
                ],
                holes: [],
                studs: [[1, 0.5]],
                surface: "flat",
              }),
              rgb: "000000",
            },
          ],
        ]),
        { projection, omitBase: true },
      );
      const width = 600,
        height = 300;
      const image = rasterizeIsometric(
        { ...scene, shadeRims: projection === "isometric" },
        width,
        height,
      );
      const fit = fitIsometric(scene.bounds, width, height);
      const grayAt = (x: number, y: number, z: number) => {
        const point = project(x, y, z, projection);
        const column = Math.floor(fit.x + fit.scale * point.x);
        const row = Math.floor(fit.y + fit.scale * point.y);
        return image.pixels[(row * width + column) * 4];
      };
      const face = grayAt(0.5, 0.5, 0.4);
      // Sample the lit, inward-facing part of each rim at print resolution.
      expect(grayAt(2.03, 0.5, 0.4)).toBeGreaterThan(face + 15);
      expect(grayAt(0.81, 0.31, 0.6)).toBeGreaterThan(face + 15);
      expect(grayAt(0.5, 0.23, 0.4)).toBe(face);
    },
  );

  it.each(["191919", "EEEEEE"])(
    "makes a same-color %s join visible at diagram scale while leaving the middle of each tile continuous",
    (rgb) => {
      const tile = { ...piece, width: 2, height: 1 };
      const scene = buildIsometricScene(
        board([tile, { ...tile, id: "neighbor", x: 2 }], 4, 1),
        new Map([["part:0", { ...entry(), rgb }]]),
        { projection: "guide", omitBase: true },
      );
      // 20 pixels per stud at 300 dpi is about 1.7 mm per stud on the page.
      const frame = rasterizeIsometric(
        {
          ...scene,
          bounds: { minX: 0, minY: 0, maxX: 4, maxY: 1 },
          outlinePieces: true,
        },
        80,
        20,
      );
      const gray = (x: number) => frame.pixels[(10 * frame.width + x) * 4];
      const face = gray(10);
      // Two adjacent print pixels span roughly half a point across the join.
      for (const x of [39, 40])
        expect(Math.abs(gray(x) - face)).toBeGreaterThan(40);
      for (const x of [19, 20, 59, 60]) expect(gray(x)).toBe(face);
    },
  );

  it("keeps edge-to-edge printed color on a black tile's lit rim", () => {
    const tile = { ...piece, width: 1, height: 1 };
    const catalogEntry = {
      ...entry(),
      rgb: "000000",
      artwork: { image_url: "red-print" },
    } as TileCatalogEntry;
    const scene = buildIsometricScene(
      board([tile], 1, 1),
      new Map([["part:0", catalogEntry]]),
      { projection: "guide", omitBase: true },
    );
    const textures = new Map([
      [
        "red-print",
        {
          width: 1,
          height: 1,
          data: new Uint8ClampedArray([255, 0, 0, 255]),
        },
      ],
    ]);
    const image = rasterizeIsometric(scene, 120, 120, textures);
    const fit = fitIsometric(scene.bounds, image.width, image.height);
    const rim = project(0.03, 0.5, 0.4, "guide");
    const x = Math.floor(rim.x * fit.scale + fit.x);
    const y = Math.floor(rim.y * fit.scale + fit.y);
    const pixel = (y * image.width + x) * 4;
    const [red, green, blue] = image.pixels.subarray(pixel, pixel + 3);
    expect(red - Math.max(green, blue)).toBeGreaterThan(100);
  });

  it.each(["isometric", "guide"] as const)(
    "renders the same visible colors and ownership when a %s scene arrives in chunks",
    (projection) => {
      const source = "chunk-print";
      const scene = buildIsometricScene(
        board([
          {
            ...piece,
            id: "brick",
            x: 1,
            y: 2,
            width: 1,
            height: 2,
            height_ldu: 48,
            z: 4,
          },
          { ...piece, id: "plate", width: 2, height: 2 },
        ]),
        new Map([
          [
            "part:0",
            { ...entry(), artwork: { image_url: source } } as TileCatalogEntry,
          ],
        ]),
        { projection },
      );
      scene.outlinePieces = projection === "guide";
      const textures = new Map([
        [
          source,
          {
            width: 2,
            height: 1,
            data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 128]),
          },
        ],
      ]);
      const buffers = {
        pixels: new Uint8ClampedArray(100 * 80 * 4),
        owners: new Uint32Array(100 * 80),
        depths: new Float32Array(100 * 80),
      };
      rasterizeIsometric(
        { ...scene, instances: scene.instances.slice(0, 2) },
        100,
        80,
        textures,
        buffers,
      );
      const chunked = rasterizeIsometric(
        { ...scene, instances: scene.instances.slice(2) },
        100,
        80,
        textures,
        buffers,
        { preserveBuffers: true },
      );
      const regular = rasterizeIsometric(scene, 100, 80, textures);
      expect(chunked.pixels).toEqual(regular.pixels);
      expect(chunked.owners).toEqual(regular.owners);
      if (projection === "guide") {
        // The plate's front edge projects into the middle of the brick's printed top.
        const edge = project(1.3, 2, 0.4, projection);
        const fit = fitIsometric(scene.bounds, chunked.width, chunked.height);
        const x = Math.floor(fit.x + edge.x * fit.scale);
        const y = Math.floor(fit.y + edge.y * fit.scale);
        const pixel = (row: number) => (row * chunked.width + x) * 4;
        const surface = chunked.pixels.slice(pixel(y + 4), pixel(y + 4) + 4);
        for (const row of [y - 1, y, y + 1]) {
          expect(chunked.owners[row * chunked.width + x]).toBe(1);
          expect(chunked.pixels.slice(pixel(row), pixel(row) + 4)).toEqual(
            surface,
          );
        }
      }
      expect(chunked.owners.some((owner) => owner === 1)).toBe(true);
      expect(chunked.owners.some((owner) => owner === 2)).toBe(true);
    },
  );
});
