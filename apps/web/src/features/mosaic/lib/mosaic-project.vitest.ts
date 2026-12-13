import { describe, expect, it, vi } from "vitest";
import {
  createRecoveryCopy,
  decodeRecoveryCopy,
  decodeMosaicProject,
  encodeMosaicProject,
  type MosaicProject,
} from "./mosaic-project";
import { MAX_EXTRA_QUANTITY, type TileCatalogEntry } from "./mosaic-types";

const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAE/wH+RQZBvgAAAABJRU5ErkJggg==";
const input = () =>
  new File(
    [Uint8Array.from(atob(png), (c) => c.charCodeAt(0))],
    "art.photo.png",
    { type: "image/png", lastModified: 12345 },
  );
function read(blob: Blob) {
  return new Promise<string>((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.readAsDataURL(blob);
  });
}
const draft: MosaicProject = {
  file: null,
  dimensions: null,
  crop: null,
  size: 32,
  color32: 2,
  multiple: false,
  columns: 3,
  rows: 2,
  limitCopies: false,
  maxCopies: 30,
  capInput: "",
  fillStrategy: "fewer_1x1_tiles",
  changed: true,
  pieceTypeMask: { width: 32, height: 32, cells: "23" + "0".repeat(1022) },
  brush: { size: 7, type: "3" },
  guideStart: null,
  guideTitle: "Prague in winter",
  originNames: { "theme:17": "Vintage" },
  browsedTheme: "theme:17",
  selection: [],
  extras: [],
  preferences: {
    tiles: { sizes: ["1x1"], colors: [] },
    bricks: { sizes: [], colors: null },
  },
  mosaic: null,
};
const printed: TileCatalogEntry = {
  part_id: "print1",
  color_id: 5,
  part_name: "Printed tile",
  color_name: "Red",
  rgb: "AA0000",
  element_id: null,
  element_ids: [],
  category_id: null,
  category_name: null,
  ldraw_color_id: null,
  dimensions_studs: [1, 2],
  height_ldu: 8,
  geometry_status: "verified",
  geometry_reason: null,
  placement_compatibility: "supported",
  placement_reason: null,
  bottom_connection: "stud",
  top_connection: "flat",
  brick_family: "tiles",
  decorated: true,
  artwork: {
    image_url: "data:image/png;base64," + png,
    width: 1,
    height: 2,
    sample_width: 4,
    sample_height: 8,
    samples: Array(32).fill("AA0000"),
    sources: [],
    license: "CC BY 4.0",
    orientation: "ldraw-x-right-z-up",
  },
};
const placed = {
  p: "print1",
  c: 5,
  id: "p0",
  x: 0,
  y: 0,
  width: 1,
  height: 1,
  rotation: 90 as const,
  z: 0,
  height_ldu: 8,
  top_connection: "flat" as const,
};
const placements = Array.from({ length: 512 }, (_, i) => ({
  ...placed,
  id: "p" + i,
  x: 2 * (i % 16),
  y: Math.floor(i / 16),
  width: 2,
}));
const build = {
  width: 32,
  height: 32,
  baseplate_size: 32 as const,
  baseplate_color_id: 15,
  id: "generated",
  render_revision: "r1",
  asset_base_url: "",
  baseplate_rgb: "FFFFFF",
  catalog_entries: [printed],
  placements,
  cells: Array.from({ length: 1024 }, (_, i) => ({
    p: "print1",
    c: 5,
    placement_id: "p" + Math.floor(i / 2),
  })),
  piece_count: 512,
};
const projectFile = (raw: unknown) =>
  new File([JSON.stringify(raw)], "test.legoart");

it("recovers catalog print references from a local draft without fetching or embedding the artwork", async () => {
  const path = "/v1/catalog/artwork/" + "a".repeat(64) + "/print1/5.png";
  const picked = {
    ...printed,
    originScope: "theme:17" as const,
    artwork: { ...printed.artwork!, image_url: path },
  };
  const recovered = await decodeRecoveryCopy(
    createRecoveryCopy({
      ...draft,
      selection: [picked],
      file: input(),
    }),
  );
  expect(recovered.selection[0]).toMatchObject(picked);
  expect(await read(recovered.file!)).toBe("data:image/png;base64," + png);
});

describe("portable mosaic projects", () => {
  it("reopens an empty selection with distinct empty color and size choices and its painted constraints", async () => {
    const encoded = await encodeMosaicProject(draft);
    expect(
      await decodeMosaicProject(new File([encoded], "draft.legoart")),
    ).toEqual(draft);
  });
  it("opens an older project with no extra pieces or manual title", async () => {
    const file = projectFile({
      format: "lego-art",
      version: 1,
      artwork: [],
      photo: null,
      settings: { ...draft, extras: undefined, guideTitle: undefined },
    });
    expect(await decodeMosaicProject(file)).toMatchObject({
      extras: [],
      guideTitle: "",
    });
  });
  it("reopens the original photo, crop, theme ownership and exact placed print after its catalog goes offline", async () => {
    const source = input();
    const path = "/v1/catalog/artwork/" + "a".repeat(64) + "/print1/5.png";
    const catalogPrint = {
      ...printed,
      artwork: { ...printed.artwork!, image_url: path },
    };
    const fetcher = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => {
        const response = new Response(
          Uint8Array.from(atob(png), (c) => c.charCodeAt(0)),
          { headers: { "Content-Type": "image/png" } },
        );
        // jsdom's FileReader requires a Blob from the same window.
        vi.spyOn(response, "blob").mockImplementation(
          async () =>
            new window.Blob([await response.arrayBuffer()], {
              type: response.headers.get("Content-Type") ?? "",
            }),
        );
        return response;
      });
    // jsdom has no native image decoder; the browser journey covers valid prints.
    vi.stubGlobal(
      "Image",
      class extends EventTarget {
        async decode() {}
        removeAttribute() {}
      },
    );
    try {
      const encoded = await encodeMosaicProject({
        ...draft,
        file: source,
        dimensions: { width: 1, height: 1 },
        crop: { x: 0, y: 0, width: 0.5, height: 0.5 },
        selection: [{ ...catalogPrint, originScope: "theme:17" }],
        extras: [
          { entry: catalogPrint, quantity: 3 },
          {
            entry: {
              ...printed,
              part_id: "extraPrint",
              artwork: {
                ...printed.artwork!,
                image_url: path.replace("print1", "extraPrint"),
              },
            },
            quantity: 2,
          },
        ],
        mosaic: { ...build, catalog_entries: [catalogPrint] },
        guideStart: { x: 0, y: 0 },
      });
      fetcher.mockRejectedValue(new Error("Offline"));
      const result = await decodeMosaicProject(
        new File([encoded], "reopened.legoart"),
      );
      expect(await read(result.file!)).toBe("data:image/png;base64," + png);
      expect([result.file?.name, result.file?.lastModified]).toEqual([
        "art.photo.png",
        12345,
      ]);
      expect(result.crop).toEqual({ x: 0, y: 0, width: 0.5, height: 0.5 });
      expect(result.selection[0]).toMatchObject({
        originScope: "theme:17",
        artwork: { image_url: "data:image/png;base64," + png },
      });
      expect(fetcher).toHaveBeenCalledTimes(2);
      expect(result.extras).toMatchObject([
        { entry: printed, quantity: 3 },
        { entry: { ...printed, part_id: "extraPrint" }, quantity: 2 },
      ]);
      expect(result.mosaic).toMatchObject(build);
      expect(result.guideStart).toEqual({ x: 0, y: 0 });
    } finally {
      fetcher.mockRestore();
      vi.unstubAllGlobals();
    }
  });
  it.each([
    ["zero quantity", [{ entry: { ...printed, artwork: null }, quantity: 0 }]],
    [
      "fractional quantity",
      [{ entry: { ...printed, artwork: null }, quantity: 1.5 }],
    ],
    [
      "excessive quantity",
      [
        {
          entry: { ...printed, artwork: null },
          quantity: MAX_EXTRA_QUANTITY + 1,
        },
      ],
    ],
    [
      "duplicate pairs",
      Array(2).fill({ entry: { ...printed, artwork: null }, quantity: 1 }),
    ],
    [
      "unknown artwork",
      [
        {
          entry: {
            ...printed,
            artwork: { ...printed.artwork, image_url: "artwork:0" },
          },
          quantity: 1,
        },
      ],
    ],
  ])("rejects extra pieces with %s", async (_, extras) => {
    await expect(
      decodeMosaicProject(
        projectFile({
          format: "lego-art",
          version: 1,
          artwork: [],
          photo: null,
          settings: { ...draft, extras },
        }),
      ),
    ).rejects.toThrow(/invalid/i);
  });
  it.each([
    ["footprint after rotation", { rotation: 0 }],
    ["piece height", { height_ldu: 24 }],
    ["top connection", { top_connection: "stud" }],
  ])("rejects a saved placement with inconsistent %s", async (_, patch) => {
    const mosaic = {
      ...build,
      catalog_entries: [{ ...printed, artwork: null }],
      placements: [{ ...placements[0], ...patch }, ...placements.slice(1)],
    };
    await expect(
      decodeMosaicProject(
        projectFile({
          format: "lego-art",
          version: 1,
          artwork: [],
          photo: null,
          settings: { ...draft, mosaic },
        }),
      ),
    ).rejects.toThrow(/placement geometry/i);
  });
  it.each([
    ["incomplete baseplate", { width: 31 }],
    ["unavailable color", { baseplate_color_id: 71, baseplate_rgb: "A0A5A9" }],
  ])("rejects a stale build with %s", async (_, patch) => {
    const mosaic = {
      ...build,
      ...patch,
      catalog_entries: [{ ...printed, artwork: null }],
    };
    await expect(
      decodeMosaicProject(
        projectFile({
          format: "lego-art",
          version: 1,
          artwork: [],
          photo: null,
          settings: { ...draft, changed: true, mosaic },
        }),
      ),
    ).rejects.toThrow(/baseplate layout or color/i);
  });
  it.each([undefined, null, "12345", "XXXXXX"])(
    "rejects invalid saved baseplate RGB %s",
    async (baseplate_rgb) => {
      await expect(
        decodeMosaicProject(
          projectFile({
            format: "lego-art",
            version: 1,
            artwork: [],
            photo: null,
            settings: {
              ...draft,
              mosaic: {
                ...build,
                baseplate_rgb,
                catalog_entries: [
                  { ...printed, decorated: false, artwork: null },
                ],
              },
            },
          }),
        ),
      ).rejects.toThrow();
    },
  );
  it.each([
    [15, "FFFFFF"],
    [2, "237841"],
    [null, "F4F4F5"],
    [15, "F4F4F4"],
    [2, "196C36"],
  ] as const)(
    "round-trips a build with baseplate %s and saved RGB %s",
    async (color, savedRgb) => {
      const mosaic = {
        ...build,
        baseplate_size: color === null ? null : 32,
        baseplate_color_id: color,
        baseplate_rgb: savedRgb,
        catalog_entries: [{ ...printed, decorated: false, artwork: null }],
      };
      const project = await decodeMosaicProject(
        projectFile({
          format: "lego-art",
          version: 1,
          artwork: [],
          photo: null,
          settings: { ...draft, mosaic },
        }),
      );
      const reopened = await decodeMosaicProject(
        new File([await encodeMosaicProject(project)], "again.legoart"),
      );
      expect(reopened.mosaic?.baseplate_rgb).toBe(savedRgb);
      expect(reopened.mosaic?.baseplate_size).toBe(mosaic.baseplate_size);
      expect(reopened.mosaic?.catalog_entries[0].rgb).toBe("AA0000");
      expect(reopened.mosaic?.placements).toEqual(placements);
    },
  );
  it("rejects truncated artwork whose header still reports a valid size", async () => {
    const truncated = btoa(atob(png).slice(0, 24));
    // Native decoding rejects this truncated PNG after the header size checks pass.
    vi.stubGlobal(
      "Image",
      class {
        decode() {
          return Promise.reject(new Error("Invalid image"));
        }
        removeAttribute() {}
      },
    );
    try {
      await expect(
        decodeMosaicProject(
          projectFile({
            format: "lego-art",
            version: 1,
            artwork: [truncated],
            photo: null,
            settings: draft,
          }),
        ),
      ).rejects.toThrow(/invalid printed artwork/i);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("rejects an unsupported version before interpreting its fields", async () => {
    await expect(
      decodeMosaicProject(projectFile({ format: "lego-art", version: 2 })),
    ).rejects.toThrow(/version/i);
  });
  it.each([
    [
      "mask with missing cells",
      { pieceTypeMask: { width: 32, height: 32, cells: "012" } },
    ],
    [
      "build whose cell names a different owner",
      {
        mosaic: {
          ...build,
          catalog_entries: [{ ...printed, artwork: null }],
          cells: [
            { p: "print1", c: 5, placement_id: "bogus" },
            ...build.cells.slice(1),
          ],
        },
      },
    ],
    [
      "external artwork URL",
      {
        selection: [
          {
            ...printed,
            originScope: "basic",
            artwork: {
              ...printed.artwork,
              image_url: "https://example.org/tracker",
            },
          },
        ],
      },
    ],
    [
      "brush size outside the supported range",
      { brush: { size: 200, type: "2" } },
    ],
  ])("rejects a %s", async (_, patch) => {
    await expect(
      decodeMosaicProject(
        projectFile({
          format: "lego-art",
          version: 1,
          photo: null,
          artwork: [],
          settings: { ...draft, ...patch },
        }),
      ),
    ).rejects.toThrow(/invalid/i);
  });
});
