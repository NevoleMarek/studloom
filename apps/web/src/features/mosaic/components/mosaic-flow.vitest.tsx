import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  decodeMosaicProject,
  encodeMosaicProject,
} from "../lib/mosaic-project";
import { generateMosaic } from "../lib/mosaic-api";
import type { MosaicResponse, TileCatalogEntry } from "../lib/mosaic-types";
import { MosaicView } from "./mosaic-view";
import { BrickLinkExport, RestoredBrickLinkExport } from "./bricklink-export";
import { MosaicPartsList } from "./mosaic-parts-list";
import { MosaicCreator } from "./mosaic-creator";

function renderWithQuery(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
  return view;
}

function entry(index: number): TileCatalogEntry {
  return {
    part_id: `part${index}`,
    color_id: index,
    part_name: `Tile ${index}`,
    color_name: `Color ${index}`,
    element_id: `element${index}`,
    element_ids: [`element${index}`],
    rgb: "C91A09",
    ldraw_color_id: 4,
    category_id: 1,
    category_name: "Tiles",
    dimensions_studs: index === 0 ? [1, 1] : [1, 2],
    brick_family: "tiles",
    height_ldu: 8,
    geometry_status: "verified",
    geometry_reason: "Verified dimensions",
    placement_compatibility: "supported",
    placement_reason: "Rectangular part",
    bottom_connection: "stud",
    top_connection: "flat",
  };
}
const catalogEntries = Array.from({ length: 300 }, (_, index) => ({
  ...entry(index),
  ...(index >= 250
    ? {
        decorated: true,
        artwork: {
          image_url: "data:image/png;base64,AA==",
          width: 1,
          height: 1,
          sample_width: 4,
          sample_height: 4,
          samples: Array(16).fill("C91A09"),
          orientation: "ldraw-x-right-z-up",
          license: "CC BY 4.0",
          sources: [],
        },
      }
    : {}),
}));
const patternedEntries = catalogEntries.slice(0, 250).map((item) => ({
  ...item,
  decorated: true,
  artwork: catalogEntries[250].artwork,
}));
const mosaicJson: MosaicResponse = {
  id: "demo",
  width: 3,
  height: 2,
  baseplate_rgb: "F4F4F5",
  render_revision: "r2",
  asset_base_url: "",
  piece_count: 2,
  placements: [
    {
      id: "brick",
      p: "part0",
      c: 0,
      x: 0,
      y: 0,
      width: 2,
      height: 2,
      rotation: 90,
      z: 0,
      height_ldu: 24,
      top_connection: "stud",
    },
    {
      id: "tile",
      p: "part1",
      c: 1,
      x: 2,
      y: 0,
      width: 1,
      height: 2,
      rotation: 0,
      z: 0,
      height_ldu: 8,
      top_connection: "flat",
    },
  ],
  cells: [0, 0, 1, 0, 0, 1].map((index) => ({
    p: `part${index}`,
    c: index,
    placement_id: index ? "tile" : "brick",
  })),
  catalog_entries: [entry(0), entry(1)],
};
const json = (data: unknown) =>
  ({ ok: true, json: async () => data }) as Response;
function imageInput() {
  if (screen.queryByRole("dialog", { name: "Collections" }))
    fireEvent.click(screen.getByRole("button", { name: "Close Collections" }));
  fireEvent.click(screen.getByRole("tab", { name: "Image" }));
  return screen.getByLabelText(/^(Choose|Replace) image$/, {
    selector: "input",
  });
}

// jsdom does not decode image bytes. Control the browser decode boundary so
// rejected and out-of-order replacements use the same flow as real uploads.
const decoding = new Map<
  string,
  { load: (width: number, height: number) => void; fail: () => void }
>();
async function loadSource(width = 400, height = 200) {
  await act(async () => {
    const pending = Array.from(decoding.values()).at(-1);
    if (!pending) throw new Error("No photo is waiting to decode");
    pending.load(width, height);
  });
}
function projectBuild() {
  const part = {
    ...entry(0),
    color_id: 2,
    color_name: "Green",
    rgb: "237841",
    dimensions_studs: [4, 4] as [number, number],
  };
  const placements = Array.from({ length: 64 }, (_, i) => ({
    ...mosaicJson.placements[1],
    id: `tile-${i}`,
    p: part.part_id,
    c: part.color_id,
    x: 4 * (i % 8),
    y: 4 * Math.floor(i / 8),
    width: 4,
    height: 4,
  }));
  const built: MosaicResponse = {
    ...mosaicJson,
    id: "original-build",
    width: 32,
    height: 32,
    baseplate_size: null,
    baseplate_rgb: "FFFFFF",
    baseplate_color_id: 15,
    fill_strategy: "balanced",
    piece_count: 64,
    catalog_entries: [part],
    placements,
    cells: Array.from({ length: 1024 }, (_, i) => ({
      p: part.part_id,
      c: part.color_id,
      placement_id:
        placements[Math.floor(i / 128) * 8 + Math.floor((i % 32) / 4)].id,
    })),
  };
  return { part, built };
}
function decodablePhoto() {
  const png = Uint8Array.from(
    atob(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2X8AAAAASUVORK5CYII=",
    ),
    (c) => c.charCodeAt(0),
  );
  return new File([png], "portrait.png", { type: "image/png" });
}
async function choosePhoto() {
  const photo = new File(["photo bytes"], "photo.png", { type: "image/png" });
  fireEvent.change(imageInput(), { target: { files: [photo] } });
  await loadSource();
  return photo;
}
describe("Mosaic flow", () => {
  beforeEach(() => {
    decoding.clear();
    vi.stubGlobal(
      "Image",
      class {
        src = "";
        naturalWidth = 0;
        naturalHeight = 0;
        decode() {
          return new Promise<void>((resolve, reject) => {
            decoding.set(this.src, {
              load: (width, height) => {
                this.naturalWidth = width;
                this.naturalHeight = height;
                decoding.delete(this.src);
                resolve();
              },
              fail: () => {
                decoding.delete(this.src);
                reject(new Error("Decode failed"));
              },
            });
          });
        }
      },
    );
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const BrowserURL = globalThis.URL;
    vi.stubGlobal(
      "URL",
      class extends BrowserURL {
        static createObjectURL = vi.fn((file: File) => `blob:${file.name}`);
        static revokeObjectURL = vi.fn();
      },
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
        const url = new URL(String(input));
        if (url.pathname === "/v1/catalog/themes")
          return json({
            color_swatches: { 15: "F4F4F4", 2: "196C36", 71: "A0A5A9" },
            revision: "catalog",
            entries: [
              {
                theme_id: 900,
                name: "Patterns",
                parent_id: null,
                path: "Patterns",
                ready_count: 250,
              },
              {
                theme_id: 158,
                name: "Star Wars",
                parent_id: null,
                path: "Star Wars",
                ready_count: 10,
              },
              {
                theme_id: 159,
                name: "Subtheme",
                parent_id: 158,
                path: "Star Wars › Subtheme",
                ready_count: 10,
              },
              {
                theme_id: 246,
                name: "Harry Potter",
                parent_id: null,
                path: "Harry Potter",
                ready_count: 15,
              },
              {
                theme_id: 247,
                name: "Subtheme",
                parent_id: 246,
                path: "Harry Potter › Subtheme",
                ready_count: 15,
              },
              {
                theme_id: 504,
                name: "Duplo",
                parent_id: null,
                path: "Duplo",
                ready_count: 0,
              },
            ],
          });
        if (url.pathname === "/v1/catalog/parts") {
          const query = url.searchParams.get("q") ?? "";
          const collections = url.searchParams.getAll("collections");
          const source = collections.includes("theme:900")
            ? patternedEntries
            : catalogEntries;
          const matching = source.filter(
            (item) =>
              item.part_name.includes(query) &&
              (!url.searchParams.get("brick_family") ||
                item.brick_family === url.searchParams.get("brick_family")) &&
              (url.searchParams.get("decorated") !== "true" ||
                !!item.artwork) &&
              (!collections.length ||
                collections.some((key) =>
                  key === "basic"
                    ? !item.artwork
                    : key === "printed"
                      ? !!item.artwork
                      : key === "theme:900"
                        ? !!item.artwork
                        : ["theme:158", "theme:159"].includes(key)
                          ? item.color_id >= 250 && item.color_id < 260
                          : ["theme:246", "theme:247"].includes(key)
                            ? item.color_id >= 255 && item.color_id < 270
                            : false,
                )),
          );
          const offset = Number(url.searchParams.get("offset"));
          return json({
            revision: "catalog",
            entries: matching.slice(offset, offset + 200),
            total: matching.length,
            offset,
            limit: 200,
          });
        }
        if (url.pathname.endsWith("/bricklink"))
          return json({
            mosaic_id: "demo",
            mapped_pieces: 0,
            total_pieces: 2,
            mapped_rows: 0,
            total_rows: 2,
            mapping_version: "test",
            items: [],
            omissions: [],
            sources: [],
          });
        if (url.pathname === "/v1/mosaics/selections")
          return json({ id: "selection-token", entry_count: 300 });
        if (url.pathname === "/v1/mosaics" && options?.method === "POST")
          return json(mosaicJson);
        throw new Error(`unexpected fetch: ${url}`);
      }),
    );
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders each multi-stud placement once and inspects its footprint, height and unique piece count", () => {
    render(
      <MosaicView
        mosaic={mosaicJson}
        catalog={{ revision: "r2", entries: mosaicJson.catalog_entries }}
      />,
    );
    const group = screen.getByRole("group", { name: "3 by 2 stud mosaic" });
    expect(within(group).getAllByRole("button")).toHaveLength(2);
    const brick = screen.getByRole("button", {
      name: "Piece at column 1, row 1, 2 by 2 studs",
    });
    expect(brick).toHaveStyle({
      gridColumn: "1 / span 2",
      gridRow: "1 / span 2",
    });
    expect(brick.querySelector('path[fill="#C91A09"]')).toBeInTheDocument();
    fireEvent.click(brick);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("2 × 2 studs");
    expect(dialog).toHaveTextContent("24 LDU (brick height), base at 0 LDU");
    expect(dialog).toHaveTextContent("90°");
    expect(
      within(dialog).getByText("Pieces of this part/color").nextElementSibling,
    ).toHaveTextContent(/^1$/);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(
      screen.getByRole("button", {
        name: "Piece at column 3, row 1, 1 by 2 studs",
      }),
    );
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "8 LDU (plate height)",
    );
    expect(screen.getByRole("dialog")).toHaveTextContent("Flat");
  });

  it("inspects the multi-stud owner covering the last stud of a 48 by 16 mosaic", async () => {
    const placements = Array.from({ length: 192 }, (_, index) => ({
      ...mosaicJson.placements[0],
      id: `piece${index}`,
      p: index === 191 ? "part1" : "part0",
      c: index === 191 ? 1 : 0,
      x: (index % 24) * 2,
      y: Math.floor(index / 24) * 2,
    }));
    const largeMosaic: MosaicResponse = {
      ...mosaicJson,
      width: 48,
      height: 16,
      piece_count: 192,
      placements,
      cells: Array.from({ length: 768 }, (_, index) => {
        const column = index % 48;
        const row = Math.floor(index / 48);
        const owner = Math.floor(row / 2) * 24 + Math.floor(column / 2);
        return {
          p: owner === 191 ? "part1" : "part0",
          c: owner === 191 ? 1 : 0,
          placement_id: `piece${owner}`,
        };
      }),
    };
    render(
      <MosaicView
        mosaic={largeMosaic}
        catalog={{ revision: "r2", entries: [entry(0), entry(1)] }}
      />,
    );
    const group = screen.getByRole("group", { name: "48 by 16 stud mosaic" });
    const board = within(group).getByRole("button");
    expect(group.querySelectorAll("*").length).toBeLessThan(12);
    vi.spyOn(board, "getBoundingClientRect").mockReturnValue(
      new DOMRect(20, 30, 480, 160),
    );
    fireEvent.click(board, { detail: 1, clientX: 499, clientY: 189 });
    const dialog = screen.getByRole("dialog", { name: "Tile 1" });
    expect(within(dialog).getByText("(47, 15)")).toBeInTheDocument();
    expect(within(dialog).getByText("2 × 2 studs")).toBeInTheDocument();
    expect(within(dialog).getByText("part1")).toBeInTheDocument();
    expect(within(dialog).getByText("Color 1")).toBeInTheDocument();
    expect(within(dialog).getByText("element1")).toBeInTheDocument();
    expect(
      within(dialog).getByText("Pieces of this part/color").nextElementSibling,
    ).toHaveTextContent(/^1$/);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(board).toHaveFocus());
    fireEvent.keyDown(board, { key: "ArrowUp" });
    expect(board).toHaveAccessibleName(/column 47, row 13.*Tile 0/);
    fireEvent.click(board);
    expect(screen.getByRole("dialog", { name: "Tile 0" })).toHaveTextContent(
      "(47, 13)",
    );
  });

  it("lists physical quantities by natural part number and color, combines rotations and refreshes after regeneration", () => {
    const keys = [
      ["3070bpr10", 0],
      ["3070bpr2", 0],
      ["3070b", 4],
      ["3070bpr2", 0],
      ["3070b", 0],
      ["3024", 0],
    ] as const;
    const placements = keys.map(([p, c], index) => ({
      ...mosaicJson.placements[1],
      id: String(index),
      p,
      c,
      x: index * 2,
      y: 0,
      width: 2,
      height: 1,
      rotation: index === 3 ? (180 as const) : (0 as const),
    }));
    const catalog = keys.map(([p, c]) => ({
      ...entry(c),
      part_id: p,
      part_name: `Part ${p}`,
      color_id: c,
      color_name: c === 4 ? "Red" : "Black",
      dimensions_studs: [2, 1] as [number, number],
      decorated: p.includes("pr"),
    }));
    const mosaic: MosaicResponse = {
      ...mosaicJson,
      width: 12,
      height: 1,
      piece_count: 6,
      placements,
      cells: placements.flatMap((p) =>
        Array.from({ length: 2 }, () => ({
          p: p.p,
          c: p.c,
          placement_id: p.id,
        })),
      ),
      catalog_entries: catalog,
    };
    const { rerender } = render(
      <MosaicPartsList
        placements={mosaic.placements}
        catalogByKey={
          new Map(
            catalog.map((item) => [`${item.part_id}:${item.color_id}`, item]),
          )
        }
      />,
    );
    const table = screen.getByRole("table", { name: "Parts list" });
    const rows = within(table).getAllByRole("row");
    expect(
      rows
        .slice(1, -1)
        .map((row) => within(row).getByRole("rowheader").textContent),
    ).toEqual(["3024", "3070b", "3070b", "3070bpr2", "3070bpr10"]);
    expect(rows[2]).toHaveTextContent("Black (0)");
    expect(rows[3]).toHaveTextContent("Red (4)");
    expect(within(rows[4]).getAllByRole("cell").at(-1)).toHaveTextContent(
      /^2$/,
    );
    expect(rows.at(-1)).toHaveTextContent("Total pieces6");
    const updated = {
      ...mosaic,
      id: "regenerated",
      placements: placements.slice(0, 1),
      piece_count: 1,
    };
    rerender(
      <MosaicPartsList
        placements={updated.placements}
        catalogByKey={
          new Map(
            catalog.map((item) => [`${item.part_id}:${item.color_id}`, item]),
          )
        }
      />,
    );
    const refreshed = within(
      screen.getByRole("table", { name: "Parts list" }),
    ).getAllByRole("row");
    expect(refreshed).toHaveLength(3);
    expect(refreshed[1]).toHaveTextContent("3070bpr10");
    expect(refreshed[2]).toHaveTextContent("Total pieces1");
  });

  it("pages a large buying list while keeping natural order and the full physical total", () => {
    const extras = [...catalogEntries.slice(0, 51)]
      .reverse()
      .map((entry) => ({ entry, quantity: 2 }));
    render(
      <MosaicPartsList
        placements={mosaicJson.placements}
        extras={extras}
        catalogByKey={new Map()}
      />,
    );
    const table = screen.getByRole("table", { name: "Parts list" });
    expect(screen.getByRole("status")).toHaveTextContent("1–50 of 51");
    expect(within(table).queryByText("part50")).toBeNull();
    const next = screen.getByRole("button", { name: "Next" });
    next.focus();
    fireEvent.click(next);
    expect(next).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent("51–51 of 51");
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(
      within(table).getByRole("rowheader", { name: "part50" }).closest("tr"),
    ).toHaveTextContent("Color 50 (50)2");
    expect(table.querySelector("tfoot")).toHaveTextContent("Total pieces104");
  });

  it("sorts the entire buying list alphabetically by exact color and then by natural part name before paging", () => {
    const red = { ...entry(320), color_name: "Dark Red", rgb: "720E0F" };
    const white = { ...entry(15), color_name: "White", rgb: "F4F4F4" };
    const black = {
      ...entry(0),
      part_id: "part80",
      color_name: "Black",
      rgb: "000000",
    };
    const items = [
      ...Array.from({ length: 49 }, (_, index) => ({
        ...red,
        part_id: `part${index}`,
        part_name: `Tile ${index}`,
      })),
      { ...white, part_id: "part90", part_name: "Tile 1 x 2" },
      { ...white, part_id: "part91", part_name: "Plate 1 x 10" },
      { ...white, part_id: "part93", part_name: "Plate 1 x 2" },
      { ...white, part_id: "part92", part_name: "Plate 1 x 2" },
      { ...white, part_id: "part94", color_id: 99, part_name: "Brick" },
      { ...white, part_id: "part95", part_name: "Plate 1 x 1" },
    ];
    render(
      <MosaicPartsList
        placements={[
          { ...mosaicJson.placements[0], c: 320 },
          { ...mosaicJson.placements[1], p: "part80", c: 0 },
          { ...mosaicJson.placements[1], p: "part81", c: 0 },
          { ...mosaicJson.placements[1], p: "part82", c: -1 },
        ]}
        extras={items.map((item) => ({ entry: item, quantity: 1 }))}
        catalogByKey={
          new Map([
            ["part80:0", black],
            ["part82:-1", { ...entry(-1), part_id: "part82", color_name: " " }],
          ])
        }
      />,
    );
    const table = screen.getByRole("table", { name: "Parts list" });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    const sort = screen.getByRole("checkbox", { name: "Sort by color" });
    fireEvent.click(sort);
    expect(screen.getByRole("status")).toHaveTextContent("1–50 of 58");
    const numbers = () =>
      within(table)
        .getAllByRole("rowheader")
        .map((cell) => cell.textContent);
    expect(numbers().slice(0, 4)).toEqual([
      "part81",
      "part80",
      "part0",
      "part1",
    ]);
    expect(
      within(table).getByRole("rowheader", { name: "part0" }).closest("tr"),
    ).toHaveTextContent("Dark Red (320)2");
    expect(
      within(table).getByRole("rowheader", { name: "part81" }).closest("tr"),
    ).toHaveTextContent("Black (0)");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(numbers()).toEqual([
      "part48",
      "part95",
      "part92",
      "part93",
      "part91",
      "part90",
      "part94",
      "part82",
      "Total pieces",
    ]);
    expect(
      within(table).getByRole("rowheader", { name: "part82" }).closest("tr"),
    ).toHaveTextContent("Unknown color (-1)");
    fireEvent.click(sort);
    expect(numbers()[0]).toBe("part0");
  });

  it("combines extra and placed quantities and shows the name and color of extra-only parts", () => {
    render(
      <MosaicPartsList
        placements={mosaicJson.placements}
        catalogByKey={new Map()}
        extras={[
          { entry: entry(0), quantity: 2 },
          { entry: entry(5), quantity: 4 },
        ]}
      />,
    );
    const table = screen.getByRole("table", { name: "Parts list" });
    expect(within(table).getByText("Tile 0").closest("tr")).toHaveTextContent(
      "Includes 2 extra",
    );
    expect(within(table).getByText("Tile 5").closest("tr")).toHaveTextContent(
      "Color 5 (5)",
    );
    const quantities = Array.from(
      table.querySelectorAll("tbody td.quantity"),
      (cell) => cell.textContent,
    );
    expect(quantities).toEqual(["3", "1", "4"]);
    expect(table.querySelector("tfoot")).toHaveTextContent("Total pieces8");
  });

  it.each(["generated", "restored"])(
    "refreshes %s BrickLink exports after extras change",
    async (mode) => {
      const id = mode === "restored" ? "restored-id" : mosaicJson.id;
      vi.mocked(fetch).mockImplementation(async (url, init) => {
        const path = new URL(String(url)).pathname;
        if (path.endsWith("/restore")) return json({ ...mosaicJson, id });
        const body = JSON.parse(String(init?.body));
        expect(body).toEqual({
          extras: [
            { part_id: "part5", color_id: 5, quantity: expect.any(Number) },
          ],
        });
        expect(init?.method).toBe("POST");
        if (path === `/v1/mosaics/${id}/bricklink`)
          return json({ items: [{}], omissions: [], sources: [] });
        if (path === `/v1/mosaics/${id}/bricklink.xml`)
          return new Response(String(body.extras[0].quantity));
        throw new Error("Unexpected export request");
      });
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal("isSecureContext", true);
      vi.stubGlobal("navigator", { clipboard: { writeText } });
      function exportUI(quantity: number) {
        const extras = [{ entry: entry(5), quantity }];
        return mode === "restored" ? (
          <RestoredBrickLinkExport mosaic={mosaicJson} extras={extras} />
        ) : (
          <BrickLinkExport mosaicId={id} extras={extras} />
        );
      }
      const view = render(exportUI(2));
      for (const quantity of [2, 4]) {
        if (quantity === 4) view.rerender(exportUI(quantity));
        const button = () => screen.getByRole("button", { name: "Copy XML" });
        await waitFor(() => expect(button()).toBeEnabled());
        fireEvent.click(button());
        expect(writeText).toHaveBeenLastCalledWith(String(quantity));
      }
    },
  );

  async function openCollections() {
    fireEvent.click(screen.getByRole("button", { name: /^Collections/ }));
    await screen.findByRole("dialog", { name: "Collections" });
    await waitFor(() => {
      expect(screen.queryByText("Loading catalog…")).not.toBeInTheDocument();
      expect(
        screen.queryByText("Loading theme collections…"),
      ).not.toBeInTheDocument();
    });
  }
  const piece = (index: number) =>
    screen.getByLabelText(new RegExp(`Tile ${index} ·`), {
      selector: 'input[type="checkbox"]',
    });
  const click = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));
  const browse = (name: string) =>
    fireEvent.click(
      within(screen.getByRole("treeitem", { name })).getByRole("button", {
        name: new RegExp(`^${name.split(" (")[0]}`),
      }),
    );
  const close = () => click("Close Collections");
  const payloads = () =>
    vi
      .mocked(fetch)
      .mock.calls.filter(([url]) => String(url).includes("/mosaics/selections"))
      .map(([, options]) => JSON.parse(String(options?.body)));
  async function choosePieces() {
    await openCollections();
    browse("Patterns (theme 900)");
    fireEvent.click(await screen.findByLabelText(/Tile 0 ·/));
    close();
  }

  const cropUploads = () =>
    vi
      .mocked(fetch)
      .mock.calls.filter(
        ([input]) => new URL(String(input)).pathname === "/v1/mosaics",
      )
      .map(([input]) => new URL(String(input)).searchParams);
  const cropControl = () => screen.getByRole("button", { name: "Move crop" });

  it("discards a failed starter request after a newer baseplate edit", async () => {
    const originalFetch = vi.mocked(fetch).getMockImplementation()!;
    let rejectRequest!: (error: Error) => void;
    vi.mocked(fetch).mockImplementation((input, options) => {
      if (String(input).includes("q=3070b"))
        return new Promise<Response>((_, reject) => {
          rejectRequest = reject;
        });
      return originalFetch(input, options);
    });
    renderWithQuery(<MosaicCreator />);
    await openCollections();
    const start = screen.getByRole("button", { name: "1×1 tiles" });
    fireEvent.click(start);
    expect(start).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(start);
    expect(
      vi
        .mocked(fetch)
        .mock.calls.filter(([url]) => String(url).includes("q=3070b")),
    ).toHaveLength(1);
    close();
    fireEvent.click(screen.getByRole("radio", { name: "Green" }));
    await act(async () => {
      rejectRequest(new Error("Catalog offline"));
    });
    await openCollections();
    const presets = screen.getByRole("region", { name: "Starter presets" });
    expect(
      within(presets).getByRole("button", { name: "1×1 tiles" }),
    ).not.toHaveAttribute("aria-disabled");
    expect(within(presets).queryByRole("alert")).toBeNull();
  });

  it("takes an empty Mosaic directly to the Image uploader and gives the next step once a photo is chosen", async () => {
    renderWithQuery(<MosaicCreator />);
    const mosaicTab = screen.getByRole("tab", { name: "Mosaic" });
    fireEvent.click(mosaicTab);
    const panel = screen.getByRole("tabpanel", { name: "Mosaic" });
    expect(panel).toHaveTextContent("Choose an image in the Image tab");
    expect(
      within(panel).getByRole("button", { name: "Build guide PDF" }),
    ).toBeDisabled();
    fireEvent.click(
      within(panel).getByRole("button", { name: "Choose image" }),
    );
    const uploader = within(
      screen.getByRole("tabpanel", { name: "Image" }),
    ).getByLabelText("Choose image");
    await waitFor(() => expect(uploader).toHaveFocus());
    fireEvent.change(uploader, {
      target: {
        files: [new File(["photo"], "photo.png", { type: "image/png" })],
      },
    });
    await loadSource();
    fireEvent.click(mosaicTab);
    expect(
      within(screen.getByRole("main")).getByRole("status"),
    ).toHaveTextContent("Select at least one piece");
    expect(
      within(panel).queryByRole("button", { name: "Choose image" }),
    ).toBeNull();
  });

  it("opens a downloaded project in a fresh editor, restores its exact build and uses its photo and pieces for subsequent edits", async () => {
    const { part, built } = projectBuild();
    const regenerated = {
      ...built,
      id: "regenerated-build",
      baseplate_size: 32 as const,
      fill_strategy: "fewer_pieces" as const,
      color_swatches: { 2: "196C36", 15: "F4F4F4" },
      baseplate_rgb: "F4F4F4",
      catalog_entries: [{ ...part, rgb: "196C36" }],
    };
    let current = built;
    const originalFetch = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, options) => {
      const path = new URL(String(input)).pathname;
      if (path === "/v1/mosaics/restore") {
        expect(JSON.parse(String(options?.body)).baseplate_size).toBe(32);
        return json({ ...regenerated, id: "reopened-build" });
      }
      if (path === "/v1/mosaics") return json(current);
      if (path === "/v1/catalog/parts")
        return json({
          entries: [part],
          total: 1,
          limit: 200,
          offset: 0,
          revision: "v1",
        });
      return originalFetch(input, options);
    });
    const photo = decodablePhoto();
    const first = renderWithQuery(<MosaicCreator />);
    const guidePanel = () =>
      within(screen.getByRole("group", { name: "Mosaic controls" }));
    const settings = () =>
      within(screen.getByRole("complementary", { name: "Settings" }));
    await openCollections();
    browse("Tiles");
    fireEvent.click(await screen.findByRole("checkbox", { name: "4 × 4" }));
    close();
    fireEvent.change(imageInput(), { target: { files: [photo] } });
    await loadSource(1, 1);
    fireEvent.click(screen.getByRole("tab", { name: "Brush" }));
    click("Plate");
    fireEvent.change(screen.getByRole("slider", { name: "Brush size" }), {
      target: { value: "5" },
    });
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    await screen.findByRole("group", { name: "32 by 32 stud mosaic" });
    fireEvent.click(
      guidePanel().getByRole("button", { name: "Build guide PDF" }),
    );
    fireEvent.change(
      guidePanel().getByRole("textbox", { name: /manual title/i }),
      {
        target: { value: "Family portrait" },
      },
    );
    expect(
      guidePanel().getByRole("button", { name: "Download PDF" }),
    ).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Column"), {
      target: { value: "4" },
    });
    fireEvent.blur(screen.getByLabelText("Column"));
    const downloaded = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    fireEvent.click(settings().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(downloaded).toHaveBeenCalledOnce());
    const readDownload = () =>
      decodeMosaicProject(
        new File(
          [vi.mocked(URL.createObjectURL).mock.calls.at(-1)![0] as Blob],
          "portrait.legoart",
        ),
      );
    const saved = await readDownload();
    const green = saved.mosaic!.catalog_entries[0];
    const white = {
      ...green,
      color_id: 15,
      color_name: "White",
      rgb: "FFFFFF",
    };
    saved.selection.push({ ...white, originScope: "basic" });
    saved.extras = [
      { entry: green, quantity: 1 },
      { entry: white, quantity: 3 },
    ];
    const savedFile = new File(
      [await encodeMosaicProject(saved)],
      "portrait.legoart",
    );
    first.unmount();
    current = regenerated;
    renderWithQuery(<MosaicCreator />);
    expect(document.body).toHaveFocus();
    fireEvent.change(screen.getByLabelText("Project file"), {
      target: { files: [savedFile] },
    });
    await waitFor(() => expect(decoding.has("blob:portrait.png")).toBe(true));
    await loadSource(1, 1);
    await screen.findByRole("group", { name: "32 by 32 stud mosaic" });
    expect(
      screen.getByRole("tab", { name: "Mosaic", selected: true }),
    ).toHaveFocus();
    expect(
      screen.getByText("Project opened.").closest('[aria-live="polite"]'),
    ).toBeInTheDocument();
    expect(cropUploads()).toHaveLength(1);
    await waitFor(() =>
      expect(
        vi
          .mocked(fetch)
          .mock.calls.map(([url]) => new URL(String(url)).pathname),
      ).toContain("/v1/mosaics/reopened-build/bricklink"),
    );
    expect(
      screen.getByRole("group", { name: /stud mosaic/ }).firstElementChild,
    ).toHaveStyle({ backgroundColor: "#FFFFFF" });
    expect(
      guidePanel().getByRole("button", { name: "Build guide PDF" }),
    ).toHaveAccessibleDescription("64 pieces");
    fireEvent.click(
      guidePanel().getByRole("button", { name: "Build guide PDF" }),
    );
    expect(
      guidePanel().getByRole("textbox", { name: /manual title/i }),
    ).toHaveValue("Family portrait");
    expect(screen.getByLabelText("Column")).toHaveValue(4);
    fireEvent.click(screen.getByRole("tab", { name: "Buying List" }));
    expect(screen.getByRole("table", { name: "Parts list" })).toHaveTextContent(
      "Green (2)65",
    );
    expect(
      screen
        .getByRole("table", { name: "Parts list" })
        .querySelector(".bom-artwork"),
    ).toHaveStyle({ backgroundColor: "#237841" });
    const whiteRow = () =>
      within(screen.getByRole("table", { name: "Parts list" })).getByRole(
        "row",
        { name: /White \(15\)/ },
      );
    expect(whiteRow().querySelector(".bom-artwork")).toHaveStyle({
      backgroundColor: "#FFFFFF",
    });
    fireEvent.click(settings().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(downloaded).toHaveBeenCalledTimes(2));
    const reopened = await readDownload();
    expect(reopened.selection).toEqual(saved.selection);
    expect(reopened.extras).toEqual(saved.extras);
    fireEvent.click(screen.getByRole("tab", { name: "Brush" }));
    expect(screen.getByRole("slider", { name: "Brush size" })).toHaveValue("5");
    expect(screen.getByRole("button", { name: "Plate" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await openCollections();
    browse("Tiles");
    expect(
      await screen.findByRole("checkbox", { name: "4 × 4" }),
    ).toBeChecked();
    close();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    fireEvent.change(screen.getByLabelText("Fill strategy"), {
      target: { value: "fewer_pieces" },
    });
    await waitFor(() => expect(cropUploads()).toHaveLength(2));
    expect(cropUploads()[1].get("fill_strategy")).toBe("fewer_pieces");
    expect(payloads().at(-1)).toEqual({ allowed: ["part0:2", "part0:15"] });
    const posted = vi
      .mocked(fetch)
      .mock.calls.filter(
        ([url]) => new URL(String(url)).pathname === "/v1/mosaics",
      )
      .at(-1)![1]?.body as File;
    expect(posted.name).toBe("portrait.png");
    expect(posted.size).toBe(photo.size);
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    await waitFor(() =>
      expect(
        screen.getByRole("group", { name: /stud mosaic/ }).firstElementChild,
      ).toHaveStyle({ backgroundColor: "#F4F4F4" }),
    );
    fireEvent.click(screen.getByRole("tab", { name: "Buying List" }));
    expect(
      screen
        .getByRole("table", { name: "Parts list" })
        .querySelector(".bom-artwork"),
    ).toHaveStyle({ backgroundColor: "#196C36" });
    expect(whiteRow()).toHaveTextContent("Includes 3 extra");
    expect(whiteRow().querySelector(".bom-artwork")).toHaveStyle({
      backgroundColor: "#F4F4F4",
    });
    fireEvent.click(settings().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(downloaded).toHaveBeenCalledTimes(3));
    const updated = await readDownload();
    expect(updated.selection).toEqual([
      { ...saved.selection[0], rgb: "196C36" },
      { ...saved.selection[1], rgb: "F4F4F4" },
    ]);
    expect(updated.extras).toEqual([
      { entry: { ...saved.extras[0].entry, rgb: "196C36" }, quantity: 1 },
      { entry: { ...saved.extras[1].entry, rgb: "F4F4F4" }, quantity: 3 },
    ]);
    downloaded.mockRestore();
  });

  it.each(["first build", "updated build"])(
    "resumes a saved pending %s with the saved settings",
    async (stage) => {
      const { part, built } = projectBuild();
      const original = vi.mocked(fetch).getMockImplementation()!;
      let pending = stage === "first build";
      vi.mocked(fetch).mockImplementation(async (input, options) => {
        const path = new URL(String(input)).pathname;
        if (path === "/v1/catalog/parts")
          return json({
            entries: [part],
            total: 1,
            limit: 200,
            offset: 0,
            revision: "v1",
          });
        if (path === "/v1/mosaics")
          return pending ? new Promise<Response>(() => {}) : json(built);
        return original(input, options);
      });
      const editor = renderWithQuery(<MosaicCreator />);
      await openCollections();
      browse("Tiles");
      fireEvent.click(await screen.findByRole("checkbox", { name: "4 × 4" }));
      close();
      const photo = decodablePhoto();
      fireEvent.change(imageInput(), { target: { files: [photo] } });
      await loadSource(1, 1);
      if (stage === "updated build") {
        fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
        await waitFor(() =>
          expect(
            screen.getByRole("button", { name: "Build guide PDF" }),
          ).toBeEnabled(),
        );
        pending = true;
        fireEvent.click(screen.getByRole("radio", { name: "Green" }));
      }
      await waitFor(() =>
        expect(cropUploads()).toHaveLength(stage === "first build" ? 1 : 2),
      );
      const download = vi
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(() => {});
      click("Save");
      await waitFor(() => expect(download).toHaveBeenCalledOnce());
      const draft = new File(
        [vi.mocked(URL.createObjectURL).mock.calls.at(-1)![0] as Blob],
        "draft.legoart",
      );
      download.mockRestore();
      const saved = await decodeMosaicProject(draft);
      expect(saved.changed).toBe(true);
      expect(saved.mosaic?.id ?? null).toBe(
        stage === "first build" ? null : "original-build",
      );
      editor.unmount();
      pending = false;
      vi.mocked(fetch).mockClear();
      renderWithQuery(<MosaicCreator />);
      fireEvent.change(screen.getByLabelText("Project file"), {
        target: { files: [draft] },
      });
      await waitFor(() => expect(decoding.has("blob:portrait.png")).toBe(true));
      await loadSource(1, 1);
      await screen.findByText("Project opened.");
      fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "Build guide PDF" }),
        ).toBeEnabled(),
      );
      expect(
        cropUploads().map((params) => params.get("baseplate_color_id")),
      ).toEqual([stage === "first build" ? "15" : "2"]);
    },
  );

  it("opens a settings-only project while a generation is running and ignores the superseded result", async () => {
    const view = renderWithQuery(<MosaicCreator />);
    fireEvent.click(screen.getByRole("radio", { name: "Green" }));
    fireEvent.click(screen.getByLabelText("Experimental: multiple baseplates"));
    fireEvent.change(screen.getByLabelText("Rows (Y)"), {
      target: { value: "2" },
    });
    const downloaded = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    click("Save");
    await waitFor(() => expect(downloaded).toHaveBeenCalledOnce());
    const project = new File(
      [vi.mocked(URL.createObjectURL).mock.calls.at(-1)![0] as Blob],
      "draft.legoart",
    );
    downloaded.mockRestore();
    view.unmount();
    let finish!: (response: Response) => void;
    const original = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation((input, options) =>
      new URL(String(input)).pathname === "/v1/mosaics"
        ? new Promise<Response>((resolve) => {
            finish = resolve;
          })
        : original(input, options),
    );
    renderWithQuery(<MosaicCreator />);
    await choosePieces();
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    await waitFor(() => expect(cropUploads()).toHaveLength(1));
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    fireEvent.change(screen.getByLabelText("Project file"), {
      target: { files: [project] },
    });
    const dialog = await screen.findByRole("alertdialog", {
      name: "Discard unsaved changes?",
    });
    const cancel = within(dialog).getByRole("button", { name: "Cancel" });
    expect(cancel).toHaveFocus();
    fireEvent.click(cancel);
    await waitFor(() => expect(opener).toHaveFocus());
    expect(screen.getByRole("radio", { name: "White" })).toBeChecked();
    fireEvent.change(screen.getByLabelText("Project file"), {
      target: { files: [project] },
    });
    fireEvent.click(
      await screen.findByRole("button", { name: "Discard and open" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "Green" })).toBeChecked(),
    );
    expect(screen.getByLabelText("Rows (Y)")).toHaveValue("2");
    expect(
      screen.getByRole("tab", { name: "Image", selected: true }),
    ).toHaveFocus();
    await act(async () => finish(json(mosaicJson)));
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    expect(screen.queryByRole("group", { name: /stud mosaic/ })).toBeNull();
    expect(screen.queryByText("photo.png")).toBeNull();
  });

  it("guards unsaved settings on unload and clears the guard after downloading the project", async () => {
    renderWithQuery(<MosaicCreator />);
    const canLeave = () =>
      window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    expect(canLeave()).toBe(true);
    fireEvent.click(screen.getByLabelText("Experimental: multiple baseplates"));
    expect(canLeave()).toBe(false);
    const download = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    click("Save");
    fireEvent.click(screen.getByRole("radio", { name: "Green" }));
    await waitFor(() => expect(download).toHaveBeenCalledOnce());
    expect(canLeave()).toBe(false);
    click("Save");
    await waitFor(() => expect(download).toHaveBeenCalledTimes(2));
    download.mockRestore();
    expect(canLeave()).toBe(true);
  });

  it("preserves editor settings and keyboard focus when a project file is unsupported", async () => {
    renderWithQuery(<MosaicCreator />);
    fireEvent.click(screen.getByRole("radio", { name: "Green" }));
    const opener = screen.getByRole("button", { name: "Open" });
    const invalid = new File(
      [JSON.stringify({ format: "lego-art", version: 999 })],
      "newer.legoart",
    );
    fireEvent.change(screen.getByLabelText("Project file"), {
      target: { files: [invalid] },
    });
    // The browser returns focus to the opener when the file picker closes.
    opener.focus();
    expect(await screen.findByRole("alert")).toHaveTextContent(/version/i);
    expect(opener).toHaveFocus();
    expect(screen.getByRole("radio", { name: "Green" })).toBeChecked();
  });

  it("owns shared picks by their first collection and clears that whole origin across filters after reopening", async () => {
    renderWithQuery(<MosaicCreator />);
    await choosePieces();
    await openCollections();
    browse("Star Wars (theme 158)");
    fireEvent.click(await screen.findByLabelText(/Tile 250 ·/));
    fireEvent.click(piece(255));
    browse("Harry Potter (theme 246)");
    await screen.findByLabelText(/Tile 269 ·/);
    click("Select All");
    await waitFor(() => expect(piece(269)).toBeChecked());
    fireEvent.click(screen.getByRole("tab", { name: "Selected" }));
    expect(
      screen.getByRole("button", { name: "Clear picks from Star Wars" }),
    ).toHaveTextContent("2");
    expect(
      screen.getByRole("button", { name: "Clear picks from Harry Potter" }),
    ).toHaveTextContent("14");
    expect(
      screen.getByRole("button", { name: "Clear picks from Patterns" }),
    ).toHaveTextContent("1");
    close();
    await openCollections();
    fireEvent.click(screen.getByRole("tab", { name: "Selected" }));
    fireEvent.change(screen.getByLabelText("Search parts and colors"), {
      target: { value: "Tile 269" },
    });
    await screen.findByText("1–1 of 1 part/color combinations");
    click("Clear picks from Star Wars");
    expect(piece(269)).toBeChecked();
    expect(
      screen.queryByRole("button", { name: "Clear picks from Star Wars" }),
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search parts and colors"), {
      target: { value: "" },
    });
    await screen.findByText("1–15 of 15 part/color combinations");
    expect(screen.queryByLabelText(/Tile 250 ·/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Tile 255 ·/)).not.toBeInTheDocument();
    expect(piece(0)).toBeChecked();
    expect(piece(256)).toBeChecked();
    fireEvent.click(piece(269));
    expect(
      screen.getByRole("button", { name: "Clear picks from Harry Potter" }),
    ).toHaveTextContent("13");
    expect(payloads()).toHaveLength(0);
  });

  it("clears off-page origin picks and ignores a delayed bulk add after those picks are cleared", async () => {
    renderWithQuery(<MosaicCreator />);
    await choosePieces();
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    const board = await screen.findByRole("group", { name: /stud mosaic/ });
    await openCollections();
    const original = vi.mocked(fetch).getMockImplementation()!;
    let finish!: (response: Response) => void;
    vi.mocked(fetch).mockImplementation(async (input, options) => {
      const url = new URL(String(input));
      if (
        url.pathname === "/v1/catalog/parts" &&
        url.searchParams.get("offset") === "200"
      )
        return new Promise<Response>((resolve) => {
          finish = resolve;
        });
      return original(input, options);
    });
    click("Select All");
    await waitFor(() => expect(finish).toBeDefined());
    fireEvent.click(screen.getByRole("tab", { name: "Selected" }));
    click("Clear picks from Patterns");
    expect(screen.getByText("No pieces selected.")).toBeInTheDocument();
    await act(async () =>
      finish(
        json({
          revision: "catalog",
          entries: patternedEntries.slice(200, 250),
          total: 250,
          offset: 200,
          limit: 200,
        }),
      ),
    );
    expect(screen.getByText("No pieces selected.")).toBeInTheDocument();
    close();
    expect(board).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Copy XML", hidden: true }),
    ).toBeDisabled();
    vi.useFakeTimers();
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(cropUploads()).toHaveLength(1);
    vi.useRealTimers();
    await openCollections();
    fireEvent.click(screen.getByRole("tab", { name: "Selected" }));
    expect(screen.getByText("No pieces selected.")).toBeInTheDocument();
  });

  it("clears a whole origin across selected pages while retaining other origins", async () => {
    renderWithQuery(<MosaicCreator />);
    await openCollections();
    browse("Patterns (theme 900)");
    await screen.findByLabelText(/Tile 0 ·/);
    click("Select All");
    await waitFor(() => expect(piece(0)).toBeChecked());
    browse("Star Wars (theme 158)");
    fireEvent.click(await screen.findByLabelText(/Tile 250 ·/));
    fireEvent.click(screen.getByRole("tab", { name: "Selected" }));
    click("Load more pieces");
    expect(
      screen.getByText("1–251 of 251 part/color combinations"),
    ).toBeInTheDocument();
    click("Clear picks from Patterns");
    expect(
      screen.getByText("1–1 of 1 part/color combinations"),
    ).toBeInTheDocument();
    expect(piece(250)).toBeChecked();
    expect(screen.queryByLabelText(/Tile 249 ·/)).not.toBeInTheDocument();
  });

  it("shows imported baseplate colors with an older theme catalog", async () => {
    const original = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, options) =>
      new URL(String(input)).pathname === "/v1/catalog/themes"
        ? json({ revision: "old", entries: [], basic_families: [] })
        : original(input, options),
    );
    renderWithQuery(<MosaicCreator />);
    await openCollections();
    close();
    expect(screen.getByRole("radio", { name: "White" })).toHaveStyle({
      backgroundColor: "#FFFFFF",
    });
    expect(screen.getByRole("radio", { name: "Green" })).toHaveStyle({
      backgroundColor: "#237841",
    });
  });

  it("snapshots baseplate colors with serialized latest requests while retaining the previous response color", async () => {
    const original = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, options) =>
      new URL(String(input)).pathname === "/v1/mosaics"
        ? json({
            ...mosaicJson,
            baseplate_rgb: "F4F4F4",
            baseplate_color_id: 15,
          })
        : original(input, options),
    );
    renderWithQuery(<MosaicCreator />);
    expect(screen.getByRole("radio", { name: "White" })).toBeChecked();
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "Green" })).toHaveStyle({
        backgroundColor: "#196C36",
      }),
    );
    expect(screen.getByRole("radio", { name: "White" })).toHaveStyle({
      backgroundColor: "#F4F4F4",
    });
    await choosePieces();
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    const board = (await screen.findByRole("group", { name: /stud mosaic/ }))
      .firstElementChild!;
    expect(board).toHaveStyle({ backgroundColor: "#F4F4F4" });
    expect(cropUploads()[0].get("baseplate_color_id")).toBe("15");
    const finishes: ((response: Response) => void)[] = [];
    vi.mocked(fetch).mockImplementation(async (input, options) =>
      new URL(String(input)).pathname === "/v1/mosaics"
        ? new Promise<Response>((resolve) => finishes.push(resolve))
        : original(input, options),
    );
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("radio", { name: "Green" }));
    expect(board).toHaveStyle({ backgroundColor: "#F4F4F4" });
    expect(
      screen.getByRole("button", { name: "Copy XML", hidden: true }),
    ).toBeDisabled();
    await act(async () => vi.advanceTimersByTimeAsync(299));
    expect(cropUploads()).toHaveLength(1);
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(cropUploads()[1].get("baseplate_color_id")).toBe("2");
    fireEvent.click(screen.getByLabelText("48 × 48 studs"));
    expect(
      screen.getByRole("radio", { name: "Light bluish gray" }),
    ).toBeChecked();
    expect(
      screen.queryByRole("radio", { name: "Green" }),
    ).not.toBeInTheDocument();
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(cropUploads()).toHaveLength(2);
    await act(async () =>
      finishes[0](
        json({ ...mosaicJson, id: "obsolete-green", baseplate_rgb: "196C36" }),
      ),
    );
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(board).toHaveStyle({ backgroundColor: "#F4F4F4" });
    expect([
      cropUploads()[2].get("baseplate_size"),
      cropUploads()[2].get("baseplate_color_id"),
    ]).toEqual(["48", "71"]);
    await act(async () =>
      finishes[1](json({ ...mosaicJson, id: "gray", baseplate_rgb: "A0A5A9" })),
    );
    expect(
      screen.getByRole("group", { name: /stud mosaic/ }).firstElementChild,
    ).toHaveStyle({ backgroundColor: "#A0A5A9" });
    fireEvent.click(screen.getByLabelText("32 × 32 studs"));
    expect(screen.getByRole("radio", { name: "Green" })).toBeChecked();
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect([
      cropUploads()[3].get("baseplate_size"),
      cropUploads()[3].get("baseplate_color_id"),
    ]).toEqual(["32", "2"]);
    await act(async () =>
      finishes[2](
        json({ ...mosaicJson, id: "green", baseplate_rgb: "196C36" }),
      ),
    );
    expect(
      screen.getByRole("group", { name: /stud mosaic/ }).firstElementChild,
    ).toHaveStyle({ backgroundColor: "#196C36" });
  });

  it.each([25 * 1024 * 1024, 25 * 1024 * 1024 + 1])(
    "validates the 25 MiB browser boundary for a %i byte image",
    async (bytes) => {
      renderWithQuery(<MosaicCreator />);
      await choosePieces();
      const photo = new File(["photo"], "large.png", { type: "image/png" });
      Object.defineProperty(photo, "size", { value: bytes });
      fireEvent.change(imageInput(), { target: { files: [photo] } });
      if (bytes === 25 * 1024 * 1024) {
        await loadSource();
        fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
        await screen.findByRole("group", { name: /stud mosaic/ });
        const upload = vi
          .mocked(fetch)
          .mock.calls.find(
            ([input]) => new URL(String(input)).pathname === "/v1/mosaics",
          )!;
        expect(upload[1]?.body).toBe(photo);
      } else {
        expect(screen.getByRole("alert")).toHaveTextContent(
          "Upload must be 25 MiB or smaller.",
        );
        expect(cropUploads()).toHaveLength(0);
      }
    },
  );

  it("keeps the 16-megapixel photo and its mosaic when a replacement exceeds the pixel limit", async () => {
    renderWithQuery(<MosaicCreator />);
    const selectPhoto = (name: string) =>
      fireEvent.change(imageInput(), {
        target: { files: [new File(["photo"], name, { type: "image/jpeg" })] },
      });
    selectPhoto("accepted.jpg");
    await loadSource(4000, 4000);
    const fetchCatalog = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation((input, options) => {
      if (new URL(String(input)).searchParams.get("q") === "3070b")
        return Promise.resolve(
          json({
            entries: [{ ...entry(0), part_id: "3070b" }],
            offset: 0,
            total: 1,
            limit: 200,
            revision: "catalog",
          }),
        );
      return fetchCatalog(input, options);
    });
    vi.useFakeTimers();
    await act(async () => {
      click("Use 1×1 tiles");
    });
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(screen.getByRole("group", { name: /stud mosaic/ })).toBeVisible();

    selectPhoto("oversized.jpg");
    await loadSource(4001, 4000);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Choose an image with 16 megapixels or fewer.",
    );
    expect(screen.getByRole("img", { name: "Source image" })).toHaveAttribute(
      "src",
      "blob:accepted.jpg",
    );
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    expect(screen.getByRole("group", { name: /stud mosaic/ })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Build guide PDF" }),
    ).toBeEnabled();
  });

  it("bounds and retains the experimental grid, atomically crops automatic requests and keeps a stale preview while layouts change", async () => {
    renderWithQuery(<MosaicCreator />);
    expect(screen.queryByLabelText("Columns (X)")).not.toBeInTheDocument();
    await choosePieces();
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    const board = await screen.findByRole("group", { name: /stud mosaic/ });
    expect(cropUploads()[0].get("baseplate_size")).toBe("32");
    fireEvent.click(screen.getByText("Advanced settings"));
    const toggle = screen.getByLabelText("Experimental: multiple baseplates");
    fireEvent.click(toggle);
    const columns = screen.getByLabelText("Columns (X)");
    const rows = screen.getByLabelText("Rows (Y)");
    expect(
      within(columns)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["1", "2", "3"]);
    expect(
      within(rows)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["1", "2", "3"]);
    const original = vi.mocked(fetch).getMockImplementation()!;
    const finishes: ((response: Response) => void)[] = [];
    vi.mocked(fetch).mockImplementation(async (input, options) => {
      if (new URL(String(input)).pathname === "/v1/mosaics")
        return new Promise<Response>((resolve) => finishes.push(resolve));
      return original(input, options);
    });
    vi.useFakeTimers();
    fireEvent.change(columns, { target: { value: "3" } });
    fireEvent.change(rows, { target: { value: "2" } });
    expect(screen.getByText("96 × 64 studs · 6 baseplates")).toBeVisible();
    expect(board).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Copy XML", hidden: true }),
    ).toBeDisabled();
    await act(async () => vi.advanceTimersByTimeAsync(299));
    expect(cropUploads()).toHaveLength(1);
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(cropUploads()).toHaveLength(2);
    const request = cropUploads()[1];
    expect([
      request.get("width"),
      request.get("height"),
      request.get("baseplate_size"),
    ]).toEqual(["96", "64", "32"]);
    expect(
      (Number(request.get("crop_width")) * 400) /
        (Number(request.get("crop_height")) * 200),
    ).toBeCloseTo(1.5);
    expect(
      Number(request.get("crop_x")) + Number(request.get("crop_width")) / 2,
    ).toBeCloseTo(0.5);
    expect(
      Number(request.get("crop_y")) + Number(request.get("crop_height")) / 2,
    ).toBeCloseTo(0.5);
    fireEvent.click(toggle);
    expect(screen.queryByLabelText("Columns (X)")).not.toBeInTheDocument();
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(cropUploads()).toHaveLength(2);
    await act(async () =>
      finishes[0](
        json({
          ...mosaicJson,
          id: "obsolete-layout",
          width: 96,
          height: 64,
          baseplate_size: 32,
        }),
      ),
    );
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(board).toBeInTheDocument();
    expect(
      screen.queryByRole("img", { name: "Baseplate boundaries" }),
    ).not.toBeInTheDocument();
    expect(cropUploads()).toHaveLength(3);
    expect([
      cropUploads()[2].get("width"),
      cropUploads()[2].get("height"),
    ]).toEqual(["32", "32"]);
    await act(async () => finishes[1](json(mosaicJson)));
    fireEvent.click(toggle);
    expect(screen.getByLabelText("Columns (X)")).toHaveValue("3");
    expect(screen.getByLabelText("Rows (Y)")).toHaveValue("2");
    fireEvent.click(screen.getByLabelText("48 × 48 studs"));
    fireEvent.change(screen.getByLabelText("Rows (Y)"), {
      target: { value: "3" },
    });
    expect(screen.getByText("144 × 144 studs · 9 baseplates")).toBeVisible();
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(cropUploads()).toHaveLength(4);
    expect([
      cropUploads()[3].get("width"),
      cropUploads()[3].get("height"),
      cropUploads()[3].get("baseplate_size"),
    ]).toEqual(["144", "144", "48"]);
    await act(async () => finishes[2](json(mosaicJson)));
    fireEvent.change(screen.getByLabelText("Rows (Y)"), {
      target: { value: "2" },
    });
    const input = imageInput();
    fireEvent.change(input, {
      target: {
        files: [new File(["portrait"], "portrait.png", { type: "image/png" })],
      },
    });
    await loadSource(200, 400);
    expect(cropControl().parentElement).toHaveStyle({
      left: "0%",
      width: "100%",
    });
    expect(parseFloat(cropControl().parentElement!.style.height)).toBeCloseTo(
      100 / 3,
    );
    await act(async () => vi.advanceTimersByTimeAsync(300));
    const fresh = cropUploads()[4];
    expect([fresh.get("width"), fresh.get("height")]).toEqual(["144", "96"]);
    expect(
      (Number(fresh.get("crop_width")) * 200) /
        (Number(fresh.get("crop_height")) * 400),
    ).toBeCloseTo(1.5);
  });

  it("preserves the crop through Image, Browse, Selected and baseplate changes, then resets it for a new image", async () => {
    const original = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, options) =>
      new URL(String(input)).pathname === "/v1/catalog/parts"
        ? json({
            entries: [patternedEntries[0]],
            total: 1,
            offset: 0,
            limit: 200,
            revision: "catalog",
          })
        : original(input, options),
    );
    renderWithQuery(<MosaicCreator />);
    await choosePieces();
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    await screen.findByRole("group", { name: /stud mosaic/ });
    expect(
      ["x", "y", "width", "height"].map((key) =>
        Number(cropUploads()[0].get(`crop_${key}`)),
      ),
    ).toEqual([0.25, 0, 0.5, 1]);
    imageInput();
    vi.useFakeTimers();
    fireEvent.keyDown(
      screen.getByRole("button", { name: "Resize crop top left" }),
      { key: "ArrowRight", shiftKey: true },
    );
    const frame = cropControl().parentElement!;
    expect(parseFloat(frame.style.left)).toBeCloseTo(27.5);
    expect(frame).toHaveStyle({ top: "5%", width: "47.5%", height: "95%" });
    click("Collections");
    fireEvent.click(screen.getByRole("tab", { name: "Selected" }));
    expect(piece(0)).toBeChecked();
    expect(
      within(screen.getByRole("dialog", { name: "Collections" })).queryByRole(
        "tab",
        { name: "Image" },
      ),
    ).not.toBeInTheDocument();
    close();
    expect(screen.getByRole("tab", { name: "Image" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(cropControl().parentElement).toHaveStyle({
      width: "47.5%",
      height: "95%",
    });
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(cropUploads()).toHaveLength(2);
    expect(screen.getByRole("tab", { name: "Image" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    click("Collections");
    fireEvent.click(screen.getByRole("tab", { name: "Selected" }));
    expect(piece(0)).toBeChecked();
    close();
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(cropUploads()).toHaveLength(2);
    expect(parseFloat(cropControl().parentElement!.style.left)).toBeCloseTo(
      27.5,
    );
    expect(cropControl().parentElement).toHaveStyle({
      top: "5%",
      width: "47.5%",
      height: "95%",
    });
    fireEvent.click(screen.getByLabelText("48 × 48 studs"));
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(cropUploads()).toHaveLength(3);
    expect(cropUploads()[2].get("width")).toBe("48");
    expect(cropUploads()[2].get("crop_width")).toBe("0.475");
    imageInput();
    fireEvent.change(imageInput(), {
      target: {
        files: [new File(["portrait"], "portrait.png", { type: "image/png" })],
      },
    });
    await loadSource(200, 400);
    expect(cropControl().parentElement).toHaveStyle({
      left: "0%",
      top: "25%",
      width: "100%",
      height: "50%",
    });
  });

  it("keeps the previous mosaic while a pointer crop moves, invalidates exports immediately and generates only after release", async () => {
    const original = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, options) => {
      if (new URL(String(input)).pathname.endsWith("/bricklink"))
        return json({
          mosaic_id: "demo",
          mapped_pieces: 2,
          total_pieces: 2,
          mapped_rows: 2,
          total_rows: 2,
          mapping_version: "exact",
          items: [{ part_id: "part0", color_id: 0, quantity: 2 }],
          omissions: [],
          sources: [],
        });
      if (new URL(String(input)).pathname.endsWith("bricklink.xml"))
        return new Response("<INVENTORY />");
      return original(input, options);
    });
    renderWithQuery(<MosaicCreator />);
    await choosePieces();
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Copy XML", hidden: true }),
      ).toBeEnabled(),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Isometric" }));
    const board = screen.getByRole("group", { name: /stud mosaic/ });
    imageInput();
    const control = cropControl();
    const source = screen.getByRole("img", { name: "Source image" });
    vi.spyOn(source.parentElement!, "getBoundingClientRect").mockReturnValue({
      width: 200,
      height: 100,
    } as DOMRect);
    vi.stubGlobal(
      "PointerEvent",
      class extends MouseEvent {
        pointerId: number;
        constructor(type: string, options: PointerEventInit = {}) {
          super(type, options);
          this.pointerId = options.pointerId ?? 1;
        }
      },
    );
    control.setPointerCapture = vi.fn();
    control.hasPointerCapture = () => true;
    control.releasePointerCapture = vi.fn();
    vi.useFakeTimers();
    fireEvent.pointerDown(control, {
      pointerId: 1,
      button: 0,
      clientX: 50,
      clientY: 25,
    });
    fireEvent.pointerMove(control, { pointerId: 1, clientX: 70, clientY: 25 });
    await act(async () => vi.advanceTimersByTimeAsync(16));
    expect(control.parentElement).toHaveStyle({ left: "35%" });
    expect(board).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Copy XML",
        hidden: true,
      }),
    ).toBeDisabled();
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(cropUploads()).toHaveLength(1);
    fireEvent.pointerUp(control, { pointerId: 1, clientX: 70, clientY: 25 });
    await act(async () => vi.advanceTimersByTimeAsync(299));
    expect(cropUploads()).toHaveLength(1);
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(cropUploads()).toHaveLength(2);
    expect(cropUploads()[1].get("crop_x")).toBe("0.35");
    expect(control).toHaveFocus();
  });

  it("serializes crop requests, coalesces later crop edits and ignores the obsolete result", async () => {
    renderWithQuery(<MosaicCreator />);
    await choosePieces();
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    const board = await screen.findByRole("group", { name: /stud mosaic/ });
    imageInput();
    const original = vi.mocked(fetch).getMockImplementation()!;
    const finishes: ((response: Response) => void)[] = [];
    vi.mocked(fetch).mockImplementation(async (input, options) =>
      new URL(String(input)).pathname === "/v1/mosaics"
        ? new Promise<Response>((resolve) => finishes.push(resolve))
        : original(input, options),
    );
    vi.useFakeTimers();
    fireEvent.keyDown(cropControl(), { key: "ArrowRight", shiftKey: true });
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(finishes).toHaveLength(1);
    fireEvent.keyDown(cropControl(), { key: "ArrowRight", shiftKey: true });
    fireEvent.keyDown(cropControl(), { key: "ArrowRight", shiftKey: true });
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(finishes).toHaveLength(1);
    await act(async () =>
      finishes[0](json({ ...mosaicJson, id: "obsolete-crop" })),
    );
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(finishes).toHaveLength(2);
    expect(Number(cropUploads()[2].get("crop_x"))).toBeCloseTo(0.325);
    expect(fetch).not.toHaveBeenCalledWith(
      expect.stringContaining("/obsolete-crop/bricklink"),
      expect.anything(),
    );
    expect(board).toBeInTheDocument();
    await act(async () =>
      finishes[1](json({ ...mosaicJson, id: "latest-crop" })),
    );
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/latest-crop/bricklink"),
      expect.anything(),
    );
    expect(board).not.toBeInTheDocument();
  });

  const brushUpload = () => {
    const call = vi
      .mocked(fetch)
      .mock.calls.filter(
        ([input]) => new URL(String(input)).pathname === "/v1/mosaics",
      )
      .at(-1)!;
    const body = call[1]?.body;
    return {
      params: new URL(String(call[0])).searchParams,
      mask:
        body instanceof FormData
          ? (JSON.parse(String(body.get("piece_type_mask"))) as {
              width: number;
              height: number;
              cells: string;
            })
          : null,
      body,
    };
  };

  it("invalidates the previous mosaic during a brush drag, uploads the original with one completed mask, and never generates mid-stroke", async () => {
    renderWithQuery(<MosaicCreator />);
    await choosePieces();
    const photo = await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    const previous = await screen.findByRole("group", { name: /stud mosaic/ });
    fireEvent.click(screen.getByRole("tab", { name: "Brush" }));
    fireEvent.click(screen.getByRole("button", { name: "Tile" }));
    const board = screen.getByRole("grid", { name: "Piece type brush" });
    vi.spyOn(board, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 320,
      height: 320,
    } as DOMRect);
    vi.stubGlobal(
      "PointerEvent",
      class extends MouseEvent {
        pointerId = 1;
        isPrimary = true;
      },
    );
    board.setPointerCapture = vi.fn();
    board.hasPointerCapture = () => true;
    board.releasePointerCapture = vi.fn();
    vi.useFakeTimers();
    fireEvent.pointerDown(board, { button: 0, clientX: 5, clientY: 5 });
    fireEvent.pointerMove(board, { clientX: 315, clientY: 5 });
    expect(previous).toBeInTheDocument();
    expect(
      within(screen.getByRole("main")).getByRole("status"),
    ).toHaveTextContent("Previous image shown.");
    fireEvent.click(screen.getByRole("tab", { name: "Buying List" }));
    expect(
      screen.queryByRole("table", { name: "Parts list" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Brush" }));
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(cropUploads()).toHaveLength(1);
    fireEvent.pointerUp(board, { clientX: 315, clientY: 5 });
    expect(screen.getByRole("gridcell")).toHaveAccessibleName(
      "Row 1, column 32: Tile",
    );
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(cropUploads()).toHaveLength(2);
    expect(brushUpload().mask).toEqual({
      width: 32,
      height: 32,
      cells: "1".repeat(32) + "0".repeat(992),
    });
    const body = brushUpload().body as FormData;
    expect(body.get("image")).toBe(photo);
    const upload = vi
      .mocked(fetch)
      .mock.calls.filter(
        ([input]) => new URL(String(input)).pathname === "/v1/mosaics",
      )
      .at(-1)!;
    expect(upload[1]?.headers).toBeUndefined();
    expect(brushUpload().params.get("crop_x")).toBe("0.25");
  });

  it("keeps brush requests atomic with newer mask, crop, selection and layout while suppressing obsolete results", async () => {
    renderWithQuery(<MosaicCreator />);
    await choosePieces();
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    const previous = await screen.findByRole("group", { name: /stud mosaic/ });
    const original = vi.mocked(fetch).getMockImplementation()!;
    const finishes: ((response: Response) => void)[] = [];
    vi.mocked(fetch).mockImplementation(async (input, options) =>
      new URL(String(input)).pathname === "/v1/mosaics"
        ? new Promise<Response>((resolve) => finishes.push(resolve))
        : original(input, options),
    );
    fireEvent.click(screen.getByRole("tab", { name: "Brush" }));
    fireEvent.click(screen.getByRole("button", { name: "Tile" }));
    vi.useFakeTimers();
    fireEvent.keyDown(screen.getByRole("gridcell"), { key: " " });
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(finishes).toHaveLength(1);
    expect(brushUpload().mask?.cells).toBe("1" + "0".repeat(1023));
    fireEvent.click(screen.getByRole("button", { name: "Brick" }));
    fireEvent.keyDown(screen.getByRole("gridcell"), { key: " " });
    fireEvent.click(screen.getByRole("radio", { name: "48 × 48 studs" }));
    fireEvent.click(screen.getByRole("tab", { name: "Image" }));
    fireEvent.keyDown(cropControl(), { key: "ArrowRight", shiftKey: true });
    fireEvent.click(screen.getByRole("button", { name: "Collections" }));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    fireEvent.click(screen.getByLabelText(/Tile 1 ·/));
    close();
    await act(async () => vi.advanceTimersByTimeAsync(500));
    expect(finishes).toHaveLength(1);
    await act(async () =>
      finishes[0](json({ ...mosaicJson, id: "obsolete-mask" })),
    );
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(finishes).toHaveLength(2);
    expect(fetch).not.toHaveBeenCalledWith(
      expect.stringContaining("/obsolete-mask/bricklink"),
      expect.anything(),
    );
    expect(previous).toBeInTheDocument();
    const latest = brushUpload();
    expect(latest.params.get("width")).toBe("48");
    expect(latest.params.get("height")).toBe("48");
    expect(Number(latest.params.get("crop_x"))).toBeCloseTo(0.275);
    expect(latest.mask?.width).toBe(48);
    expect(latest.mask?.cells[0]).toBe("3");
    expect(latest.mask?.cells).not.toContain("1");
    expect(payloads().at(-1)).toEqual({ allowed: ["part0:0", "part1:1"] });
    await act(async () =>
      finishes[1](json({ ...mosaicJson, id: "latest-mask" })),
    );
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/latest-mask/bricklink"),
      expect.anything(),
    );
  });

  it("retains board-relative brush edits through crop changes, resamples layout with fresh undo history, and resets a replacement photo", async () => {
    renderWithQuery(<MosaicCreator />);
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Brush" }));
    expect(screen.getByRole("button", { name: "Any / Erase" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Tile" }));
    fireEvent.keyDown(screen.getByRole("gridcell"), { key: " " });
    expect(screen.getByRole("button", { name: "Undo" })).toBeEnabled();
    fireEvent.click(screen.getByRole("tab", { name: "Image" }));
    fireEvent.keyDown(cropControl(), { key: "ArrowRight" });
    fireEvent.click(screen.getByRole("tab", { name: "Brush" }));
    expect(screen.getByRole("gridcell")).toHaveAccessibleName(
      "Row 1, column 1: Tile",
    );
    expect(screen.getByRole("button", { name: "Tile" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Plate" }));
    expect(screen.getByRole("gridcell")).toHaveAccessibleName(
      "Row 1, column 1: Tile",
    );
    expect(screen.getByRole("img")).toHaveStyle({ left: "-50.5%" });
    const board = screen.getByRole("grid");
    vi.spyOn(board, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 320,
      height: 320,
    } as DOMRect);
    board.setPointerCapture = vi.fn();
    fireEvent.pointerDown(board, {
      button: 0,
      pointerId: 1,
      isPrimary: true,
      clientX: 5,
      clientY: 5,
    });
    fireEvent.click(screen.getByRole("radio", { name: "48 × 48 studs" }));
    expect(screen.getByRole("gridcell")).toHaveAccessibleName(
      "Row 1, column 1: Plate",
    );
    expect(screen.getByRole("grid")).toHaveAttribute("aria-colcount", "48");
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
    fireEvent.change(imageInput(), {
      target: {
        files: [new File(["new"], "replacement.png", { type: "image/png" })],
      },
    });
    await loadSource();
    fireEvent.click(screen.getByRole("tab", { name: "Brush" }));
    expect(screen.getByRole("gridcell")).toHaveAccessibleName(
      "Row 1, column 1: Any",
    );
    expect(screen.getByRole("button", { name: "Clear brush" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Any / Erase" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("keeps a painted draft on cancellation or decode failure and ignores a superseded decode", async () => {
    renderWithQuery(<MosaicCreator />);
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Brush" }));
    click("Tile");
    fireEvent.keyDown(screen.getByRole("gridcell"), { key: " " });
    const input = imageInput();
    const select = (name: string) =>
      fireEvent.change(input, {
        target: { files: [new File(["photo"], name, { type: "image/png" })] },
      });
    select("slow.png");
    select("bad.png");
    await act(async () => decoding.get("blob:bad.png")!.fail());
    await act(async () => decoding.get("blob:slow.png")!.load(320, 320));
    fireEvent.change(input, { target: { files: [] } });
    expect(screen.getByRole("img", { name: "Source image" })).toHaveAttribute(
      "src",
      "blob:photo.png",
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Choose a valid JPEG, PNG or WebP image.",
    );
    fireEvent.click(screen.getByRole("tab", { name: "Brush" }));
    expect(screen.getByRole("gridcell")).toHaveAccessibleName(
      "Row 1, column 1: Tile",
    );
    expect(screen.getByRole("button", { name: "Undo" })).toBeEnabled();
  });

  it("waits for source dimensions before generating and reports a decode failure", async () => {
    renderWithQuery(<MosaicCreator />);
    await choosePieces();
    fireEvent.change(imageInput(), {
      target: {
        files: [new File(["bad bytes"], "bad.png", { type: "image/png" })],
      },
    });
    vi.useFakeTimers();
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(cropUploads()).toHaveLength(0);
    await act(async () => decoding.get("blob:bad.png")!.fail());
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Choose a valid JPEG, PNG or WebP image.",
    );
  });

  it("starts empty and keeps exact cross-theme picks through Close and Escape without theme checkboxes or a draft footer", async () => {
    renderWithQuery(<MosaicCreator />);
    await openCollections();
    expect(
      screen.getByText("Choose a Basic family to select sizes and colors."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getAllByRole("treeitem")[0]).toHaveAccessibleName("basic");
    expect(screen.queryByText(/\d+ selected/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Apply" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Cancel" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Basic 1×1 pieces")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Printed pieces")).not.toBeInTheDocument();
    browse("Patterns (theme 900)");
    expect(await screen.findByLabelText(/Tile 0 ·/)).not.toBeChecked();
    fireEvent.click(piece(0));
    browse("Star Wars (theme 158)");
    expect(await screen.findByLabelText(/Tile 250 ·/)).not.toBeChecked();
    fireEvent.click(piece(250));
    browse("Harry Potter (theme 246)");
    expect(await screen.findByLabelText(/Tile 255 ·/)).not.toBeChecked();
    fireEvent.click(piece(255));
    browse("Star Wars (theme 158)");
    expect(await screen.findByLabelText(/Tile 250 ·/)).toBeChecked();
    expect(piece(255)).toBeChecked();
    close();
    await openCollections();
    expect(piece(250)).toBeChecked();
    fireEvent.click(piece(250));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await openCollections();
    expect(piece(250)).not.toBeChecked();
    browse("Patterns (theme 900)");
    expect(await screen.findByLabelText(/Tile 0 ·/)).toBeChecked();
    close();
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    await screen.findByRole("group", { name: /stud mosaic/ });
    expect(payloads()).toEqual([{ allowed: ["part0:0", "part255:255"] }]);
  });

  it("selects and clears the whole matching theme across pages while preserving outside picks on every switch", async () => {
    renderWithQuery(<MosaicCreator />);
    await openCollections();
    browse("Patterns (theme 900)");
    await screen.findByLabelText(/Tile 0 ·/);
    click("Select All");
    await waitFor(() => expect(piece(0)).toBeChecked());
    click("Load more pieces");
    expect(await screen.findByLabelText(/Tile 249 ·/)).toBeChecked();
    browse("Star Wars (theme 158)");
    await screen.findByLabelText(/Tile 250 ·/);
    click("Select All");
    await waitFor(() => expect(piece(259)).toBeChecked());
    browse("Duplo (theme 504)");
    await screen.findByText("No matching combinations.");
    expect(screen.queryByLabelText("Surface")).not.toBeInTheDocument();
    click("Clear matching");
    await waitFor(() =>
      expect(
        screen.queryByText("Updating matching pieces…"),
      ).not.toBeInTheDocument(),
    );
    browse("Harry Potter (theme 246)");
    expect(await screen.findByLabelText(/Tile 255 ·/)).toBeChecked();
    expect(piece(260)).not.toBeChecked();
    expect(screen.queryByLabelText("Surface")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search parts and colors"), {
      target: { value: "Tile 255" },
    });
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Clear matching" }),
      ).toBeEnabled(),
    );
    expect(screen.queryByLabelText(/Tile 256 ·/)).not.toBeInTheDocument();
    click("Clear matching");
    await waitFor(() => expect(piece(255)).not.toBeChecked());
    close();
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    await screen.findByRole("group", { name: /stud mosaic/ });
    expect(payloads()).toEqual([
      {
        allowed: Array.from({ length: 260 }, (_, i) => `part${i}:${i}`).filter(
          (key) => key !== "part255:255",
        ),
      },
    ]);
  });

  it("retains explicit pairs while paging and searching a decorated theme", async () => {
    renderWithQuery(<MosaicCreator />);
    await openCollections();
    browse("Patterns (theme 900)");
    await screen.findByLabelText(/Tile 0 ·/);
    click("Load more pieces");
    fireEvent.click(await screen.findByLabelText(/Tile 249 ·/));
    fireEvent.change(screen.getByLabelText("Search parts and colors"), {
      target: { value: "Tile 0" },
    });
    fireEvent.click(await screen.findByLabelText(/Tile 0 ·/));
    expect(
      screen.queryByRole("button", { name: "Load more pieces" }),
    ).not.toBeInTheDocument();
    close();
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    await screen.findByRole("group", { name: /stud mosaic/ });
    expect(payloads()).toEqual([{ allowed: ["part249:249", "part0:0"] }]);
  });

  it("navigates the hierarchical theme tree without selecting pieces, and Enter browses the focused theme", async () => {
    renderWithQuery(<MosaicCreator />);
    await openCollections();
    const parent = screen.getByRole("treeitem", {
      name: "Star Wars (theme 158)",
    });
    parent.focus();
    fireEvent.keyDown(parent, { key: "ArrowRight" });
    expect(parent).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(parent, { key: "ArrowRight" });
    const child = screen.getByRole("treeitem", {
      name: "Star Wars › Subtheme (theme 159)",
    });
    expect(child).toHaveFocus();
    expect(child).toHaveAttribute("aria-level", "2");
    expect(screen.getByRole("treeitem", { name: "basic" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.keyDown(child, { key: "Enter" });
    expect(await screen.findByLabelText(/Tile 250 ·/)).not.toBeChecked();
    expect(child).toHaveAttribute("aria-selected", "true");
    expect(within(child).queryByRole("checkbox")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search theme collections"), {
      target: { value: "Subtheme" },
    });
    expect(screen.getAllByRole("treeitem")).toHaveLength(4);
    fireEvent.change(screen.getByLabelText("Search theme collections"), {
      target: { value: "" },
    });
    expect(parent).toHaveAttribute("aria-expanded", "true");
    close();
  });

  it("validates an empty selection and keeps it empty while browsing a theme with no ready pairs", async () => {
    renderWithQuery(<MosaicCreator />);
    await choosePhoto();
    await openCollections();
    browse("Duplo (theme 504)");
    await screen.findByText(
      /No generation-ready combinations are available in this theme/,
    );
    click("Select All");
    await waitFor(() =>
      expect(
        screen.queryByText("Updating matching pieces…"),
      ).not.toBeInTheDocument(),
    );
    close();
    expect(payloads()).toEqual([]);
  });

  it("keeps basic browsing usable after theme lookup failure", async () => {
    const original = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, options) =>
      new URL(String(input)).pathname === "/v1/catalog/themes"
        ? Promise.reject(new Error("offline"))
        : original(input, options),
    );
    renderWithQuery(<MosaicCreator />);
    await openCollections();
    expect(
      await screen.findByRole("button", { name: "Retry themes" }),
    ).toBeInTheDocument();
    browse("Tiles");
    const size = await screen.findByRole("checkbox", { name: "1 × 1" });
    expect(size).not.toBeChecked();
    expect(
      within(screen.getByRole("group", { name: "Colors" })).getByRole(
        "checkbox",
        { name: "Color 0 (0)" },
      ),
    ).toBeChecked();
    fireEvent.click(size);
    close();
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    await screen.findByRole("group", { name: /stud mosaic/ });
    expect(payloads()).toEqual([{ allowed: ["part0:0"] }]);
  });

  it("keeps bulk changes atomic when a later page fails and can retry without losing existing picks", async () => {
    renderWithQuery(<MosaicCreator />);
    await openCollections();
    browse("Patterns (theme 900)");
    await screen.findByLabelText(/Tile 0 ·/);
    fireEvent.click(piece(0));
    const original = vi.mocked(fetch).getMockImplementation()!;
    let fail = true;
    vi.mocked(fetch).mockImplementation(async (input, options) => {
      const url = new URL(String(input));
      if (
        fail &&
        url.pathname === "/v1/catalog/parts" &&
        url.searchParams.get("offset") === "200"
      )
        throw new Error("offline page");
      return original(input, options);
    });
    click("Select All");
    await screen.findByText("Could not update matching pieces. Try again.");
    expect(piece(0)).toBeChecked();
    expect(piece(1)).not.toBeChecked();
    fail = false;
    click("Select All");
    await waitFor(() => expect(piece(1)).toBeChecked());
    click("Clear matching");
    await waitFor(() => expect(piece(0)).not.toBeChecked());
    close();
  });
  it.each(["Close", "Escape"])(
    "preserves mosaic and prepared XML through %s, browsing and unchanged bulk selection, then invalidates immediately on a real pick",
    async (dismissal) => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal("isSecureContext", true);
      vi.stubGlobal("navigator", { clipboard: { writeText } });
      const original = vi.mocked(fetch).getMockImplementation()!;
      vi.mocked(fetch).mockImplementation(async (input, options) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith("/bricklink"))
          return json({
            mosaic_id: "demo",
            mapped_pieces: 2,
            total_pieces: 2,
            mapped_rows: 2,
            total_rows: 2,
            mapping_version: "exact",
            items: [{ part_id: "part0", color_id: 0, quantity: 2 }],
            omissions: [],
            sources: [],
          });
        if (url.pathname.endsWith("bricklink.xml"))
          return new Response("<INVENTORY>exact mapped XML</INVENTORY>");
        return original(input, options);
      });
      renderWithQuery(<MosaicCreator />);
      await choosePieces();
      await choosePhoto();
      fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
      const board = await screen.findByRole("group", { name: /stud mosaic/ });
      const copy = () =>
        screen.getByRole("button", {
          name: "Copy XML",
          hidden: true,
        });
      await waitFor(() => expect(copy()).toBeEnabled());
      fireEvent.click(copy());
      await screen.findByText("XML copied to clipboard");
      await openCollections();
      fireEvent.change(screen.getByLabelText("Search parts and colors"), {
        target: { value: "Tile 0" },
      });
      await waitFor(() =>
        expect(screen.queryByLabelText(/Tile 1 ·/)).not.toBeInTheDocument(),
      );
      click("Select All");
      await waitFor(() =>
        expect(
          screen.queryByText("Updating matching pieces…"),
        ).not.toBeInTheDocument(),
      );
      browse("Star Wars (theme 158)");
      await screen.findByText("No matching combinations.");
      click("Clear matching");
      await waitFor(() =>
        expect(
          screen.queryByText("Updating matching pieces…"),
        ).not.toBeInTheDocument(),
      );
      if (dismissal === "Escape")
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
      else close();
      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );
      expect(board).toBeInTheDocument();
      expect(copy()).toBeEnabled();
      expect(screen.getByText("XML copied to clipboard")).toBeInTheDocument();
      await openCollections();
      fireEvent.click(await screen.findByLabelText(/Tile 250 ·/));
      expect(board).toBeInTheDocument();
      expect(
        screen.getByText(/Updating mosaic/, { selector: '[role="status"]' }),
      ).toBeInTheDocument();
      close();
      expect(copy()).toBeDisabled();
      expect(
        screen.queryByText("XML copied to clipboard"),
      ).not.toBeInTheDocument();
      expect(writeText).toHaveBeenCalledOnce();
      expect(payloads()).toHaveLength(1);
    },
  );

  it.each(["token", "upload"])(
    "ignores stale %s responses after a pending bulk selection changes the live picks",
    async (phase) => {
      renderWithQuery(<MosaicCreator />);
      await choosePieces();
      await openCollections();
      const original = vi.mocked(fetch).getMockImplementation()!;
      let resolvePage!: (response: Response) => void;
      let resolveGeneration!: (response: Response) => void;
      vi.mocked(fetch).mockImplementation(async (input, options) => {
        const url = new URL(String(input));
        if (
          url.pathname === "/v1/catalog/parts" &&
          url.searchParams.get("offset") === "200"
        )
          return new Promise<Response>((resolve) => {
            resolvePage = resolve;
          });
        if (
          url.pathname ===
          (phase === "token" ? "/v1/mosaics/selections" : "/v1/mosaics")
        )
          return new Promise<Response>((resolve) => {
            resolveGeneration = resolve;
          });
        return original(input, options);
      });
      click("Select All");
      await waitFor(() => expect(resolvePage).toBeDefined());
      close();
      await choosePhoto();
      fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
      await waitFor(() => expect(resolveGeneration).toBeDefined());
      await act(async () =>
        resolvePage(
          json({
            revision: "catalog",
            entries: patternedEntries.slice(200, 250),
            total: 250,
            offset: 200,
            limit: 200,
          }),
        ),
      );
      await openCollections();
      fireEvent.click(screen.getByRole("tab", { name: "Selected" }));
      expect(
        screen.getByText("1–200 of 250 part/color combinations"),
      ).toBeInTheDocument();
      close();
      await act(async () =>
        resolveGeneration(
          json(phase === "token" ? { id: "stale-token" } : mosaicJson),
        ),
      );
      fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
      expect(
        screen.queryByRole("group", { name: /stud mosaic/ }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Copy XML", hidden: true }),
      ).toBeDisabled();
      if (phase === "token")
        expect(
          vi
            .mocked(fetch)
            .mock.calls.some(
              ([url]) => new URL(String(url)).pathname === "/v1/mosaics",
            ),
        ).toBe(false);
    },
  );

  it("debounces rapid picks into the latest selection and leaves focus and Collections open on automatic success", async () => {
    renderWithQuery(<MosaicCreator />);
    await choosePieces();
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    await screen.findByRole("group", { name: /stud mosaic/ });
    vi.mocked(fetch).mockClear();
    await openCollections();
    vi.useFakeTimers();
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(payloads()).toEqual([]);
    fireEvent.click(piece(1));
    await act(async () => vi.advanceTimersByTimeAsync(250));
    fireEvent.click(piece(2));
    fireEvent.click(piece(1));
    piece(2).focus();
    await act(async () => vi.advanceTimersByTimeAsync(299));
    expect(payloads()).toEqual([]);
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(payloads()).toEqual([{ allowed: ["part0:0", "part2:2"] }]);
    expect(
      screen.getByRole("group", { name: /stud mosaic/, hidden: true }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("dialog", { name: "Collections" }),
    ).toBeInTheDocument();
    expect(piece(2)).toHaveFocus();
    fireEvent.click(screen.getByRole("tab", { name: "Selected" }));
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(payloads()).toHaveLength(1);
    fireEvent.click(piece(2));
    expect(screen.queryByLabelText(/Tile 2 ·/)).not.toBeInTheDocument();
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(payloads()).toEqual([
      { allowed: ["part0:0", "part2:2"] },
      { allowed: ["part0:0"] },
    ]);
    fireEvent.click(screen.getByRole("tab", { name: "Browse" }));
    fireEvent.change(screen.getByLabelText("Search parts and colors"), {
      target: { value: "Tile 0" },
    });
    browse("Star Wars (theme 158)");
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(payloads()).toHaveLength(2);
  });

  it.each(["success", "failure"])(
    "serializes generation and coalesces pending picks while ignoring a stale %s",
    async (outcome) => {
      renderWithQuery(<MosaicCreator />);
      await choosePieces();
      await choosePhoto();
      fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
      const board = await screen.findByRole("group", { name: /stud mosaic/ });
      await openCollections();
      const original = vi.mocked(fetch).getMockImplementation()!;
      const finishes: ((response: Response) => void)[] = [];
      const signals: AbortSignal[] = [];
      vi.mocked(fetch).mockImplementation(async (input, options) => {
        if (new URL(String(input)).pathname === "/v1/mosaics") {
          signals.push(options!.signal!);
          return new Promise<Response>((resolve) => finishes.push(resolve));
        }
        return original(input, options);
      });
      vi.useFakeTimers();
      fireEvent.click(piece(1));
      await act(async () => vi.advanceTimersByTimeAsync(300));
      expect(finishes).toHaveLength(1);
      fireEvent.click(piece(2));
      fireEvent.click(piece(3));
      fireEvent.click(piece(2));
      piece(3).focus();
      await act(async () => vi.advanceTimersByTimeAsync(1000));
      expect(finishes).toHaveLength(1);
      expect(signals[0].aborted).toBe(false);
      expect(board).toBeInTheDocument();
      expect(
        screen.getByText(/Updating mosaic/, { selector: '[role="status"]' }),
      ).toBeInTheDocument();
      close();
      expect(
        screen.getByRole("button", { name: "Copy XML", hidden: true }),
      ).toBeDisabled();
      fireEvent.click(screen.getByRole("tab", { name: "Buying List" }));
      expect(
        screen.queryByRole("table", { name: "Parts list" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByText("Update the mosaic to see the current buying list."),
      ).toBeInTheDocument();
      await act(async () =>
        finishes[0](
          outcome === "success"
            ? json({ ...mosaicJson, id: "stale" })
            : ({
                ok: false,
                status: 422,
                json: async () => ({ detail: "stale failure" }),
              } as Response),
        ),
      );
      await act(async () => vi.advanceTimersByTimeAsync(0));
      expect(finishes).toHaveLength(2);
      expect(payloads()).toEqual([
        { allowed: ["part0:0"] },
        { allowed: ["part0:0", "part1:1"] },
        { allowed: ["part0:0", "part1:1", "part3:3"] },
      ]);
      expect(screen.queryByText("stale failure")).not.toBeInTheDocument();
      expect(fetch).not.toHaveBeenCalledWith(
        expect.stringContaining("/stale/bricklink"),
        expect.anything(),
      );
      await act(async () => finishes[1](json({ ...mosaicJson, id: "latest" })));
      expect(screen.getByRole("tab", { name: "Buying List" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining("/latest/bricklink"),
        expect.anything(),
      );
      expect(board).not.toBeInTheDocument();
    },
  );

  it("retains the previous mosaic and collection focus after the current automatic request fails, while keeping exports and the buying list invalid", async () => {
    const original = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, options) =>
      new URL(String(input)).pathname.endsWith("/bricklink")
        ? json({
            mosaic_id: "demo",
            mapped_pieces: 2,
            total_pieces: 2,
            mapped_rows: 2,
            total_rows: 2,
            mapping_version: "exact",
            items: [{ part_id: "part0", color_id: 0, quantity: 2 }],
            omissions: [],
            sources: [],
          })
        : original(input, options),
    );
    renderWithQuery(<MosaicCreator />);
    await choosePieces();
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    const board = await screen.findByRole("group", { name: /stud mosaic/ });
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Copy XML", hidden: true }),
      ).toBeEnabled(),
    );
    const guide = screen.getByRole("button", { name: "Build guide PDF" });
    expect(guide).toHaveAccessibleDescription("2 pieces");
    await openCollections();
    const readyFetch = vi.mocked(fetch).getMockImplementation()!;
    let finishGeneration!: (response: Response) => void;
    vi.mocked(fetch).mockImplementation(async (input, options) =>
      new URL(String(input)).pathname === "/v1/mosaics"
        ? new Promise<Response>((resolve) => {
            finishGeneration = resolve;
          })
        : readyFetch(input, options),
    );
    vi.useFakeTimers();
    piece(1).focus();
    fireEvent.click(piece(1));
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(finishGeneration).toBeDefined();
    await act(async () =>
      finishGeneration(
        Response.json(
          { detail: "Selected pieces cannot cover this baseplate." },
          { status: 422 },
        ),
      ),
    );
    await act(async () => vi.advanceTimersByTimeAsync(50));
    expect(
      screen.getByRole("dialog", { name: "Collections" }),
    ).toBeInTheDocument();
    expect(piece(1)).toHaveFocus();
    expect(board).toBeInTheDocument();
    expect(screen.getByRole("alert", { hidden: true })).toHaveTextContent(
      "Selected pieces cannot cover this baseplate.",
    );
    close();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Selected pieces cannot cover this baseplate.",
    );
    expect(
      screen.getByRole("button", { name: "Copy XML", hidden: true }),
    ).toBeDisabled();
    expect(guide).toBeDisabled();
    expect(guide).not.toHaveAccessibleDescription();
    expect(
      within(screen.getByRole("main")).getByRole("alert"),
    ).toHaveTextContent("Previous image shown.");
    fireEvent.click(screen.getByRole("tab", { name: "Buying List" }));
    expect(
      screen.queryByRole("table", { name: "Parts list" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("Update the mosaic to see the current buying list."),
    ).toBeInTheDocument();
  });

  it("identifies the previous build and the missing selection when its last piece is cleared", async () => {
    renderWithQuery(<MosaicCreator />);
    await choosePieces();
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    const previous = await screen.findByRole("group", { name: /stud mosaic/ });
    await openCollections();
    fireEvent.click(screen.getByRole("tab", { name: "Selected" }));
    fireEvent.click(piece(0));
    close();
    expect(previous).toBeInTheDocument();
    expect(
      within(screen.getByRole("main")).getByRole("status"),
    ).toHaveTextContent(
      "Previous image shown. Select at least one piece to update the mosaic.",
    );
  });

  it("cancels queued work on empty selection and reports an invalid cap without stealing collection focus", async () => {
    renderWithQuery(<MosaicCreator />);
    await choosePieces();
    vi.useFakeTimers();
    await choosePhoto();
    click("Collections");
    fireEvent.click(piece(1));
    fireEvent.click(piece(0));
    fireEvent.click(piece(1));
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(payloads()).toEqual([]);
    close();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    fireEvent.click(screen.getByLabelText("Limit repeated pieces"));
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "" } });
    vi.useRealTimers();
    await openCollections();
    vi.useFakeTimers();
    piece(0).focus();
    fireEvent.click(piece(0));
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(payloads()).toEqual([]);
    expect(piece(0)).toHaveFocus();
    expect(
      screen.getByRole("dialog", { name: "Collections" }),
    ).toBeInTheDocument();
    close();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a whole number from 1 to 1024.",
    );
  });

  it("keeps a late theme response from replacing the newly browsed theme or selecting its pieces", async () => {
    renderWithQuery(<MosaicCreator />);
    await openCollections();
    const original = vi.mocked(fetch).getMockImplementation()!;
    let resolveOld!: (response: Response) => void;
    vi.mocked(fetch).mockImplementation(async (input, options) => {
      const url = new URL(String(input));
      if (
        url.pathname === "/v1/catalog/parts" &&
        url.searchParams.get("collections") === "theme:158"
      )
        return new Promise<Response>((resolve) => {
          resolveOld = resolve;
        });
      return original(input, options);
    });
    browse("Star Wars (theme 158)");
    await waitFor(() => expect(resolveOld).toBeDefined());
    browse("Harry Potter (theme 246)");
    expect(await screen.findByLabelText(/Tile 260 ·/)).not.toBeChecked();
    await act(async () =>
      resolveOld(
        json({
          revision: "late",
          entries: [catalogEntries[250]],
          total: 1,
          offset: 0,
          limit: 200,
        }),
      ),
    );
    expect(piece(260)).not.toBeChecked();
    expect(screen.queryByLabelText(/Tile 250 ·/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("treeitem", { name: "Harry Potter (theme 246)" }),
    ).toHaveAttribute("aria-selected", "true");
  });

  it("indents every theme depth cumulatively beyond four levels", async () => {
    const original = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, options) =>
      new URL(String(input)).pathname === "/v1/catalog/themes"
        ? json({
            revision: "deep",
            entries: Array.from({ length: 6 }, (_, index) => ({
              theme_id: index + 1,
              parent_id: index ? index : null,
              name: `Level ${index + 1}`,
              path: `Deep ${index + 1}`,
              ready_count: 1,
            })),
          })
        : original(input, options),
    );
    renderWithQuery(<MosaicCreator />);
    await openCollections();
    fireEvent.change(screen.getByLabelText("Search theme collections"), {
      target: { value: "Level 6" },
    });
    const rows = screen.getAllByRole("treeitem");
    expect(rows).toHaveLength(6);
    rows.forEach((row, index) =>
      expect(row).toHaveStyle({ paddingInlineStart: `${index * 24}px` }),
    );
    expect(rows[5]).toHaveAttribute("aria-level", "6");
    expect(rows[5]).toHaveAttribute("aria-selected", "false");
  });

  it("posts more than 256 explicit pairs with exact identities and uploads the image using a compact selection token", async () => {
    const photo = new File(["photo bytes"], "photo.png", { type: "image/png" });
    const allowed = Array.from({ length: 300 }, (_, i) => `part${i}:${i}`);
    await generateMosaic(photo, 32, 32, {
      allowed,
    });
    expect(payloads()).toEqual([{ allowed }]);
    const selection = vi.mocked(fetch).mock.calls[0];
    expect(selection[1]?.method).toBe("POST");
    expect(selection[1]?.headers).toEqual({
      "Content-Type": "application/json",
    });
    const upload = vi.mocked(fetch).mock.calls[1];
    const url = new URL(String(upload[0]));
    expect(url.pathname).toBe("/v1/mosaics");
    expect([...url.searchParams.entries()]).toEqual([
      ["width", "32"],
      ["height", "32"],
      ["baseplate_size", "32"],
      ["selection_id", "selection-token"],
      ["fill_strategy", "balanced"],
    ]);
    expect(upload[1]?.method).toBe("POST");
    expect(upload[1]?.body).toBe(photo);
  });

  it("disables unsupported placement and invalid RGB pair choices with concrete reasons", async () => {
    const original = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, options) => {
      const url = new URL(String(input));
      if (url.pathname === "/v1/catalog/parts")
        return json({
          revision: "r",
          total: 2,
          offset: 0,
          limit: 200,
          entries: [
            {
              ...entry(999),
              decorated: true,
              artwork: catalogEntries[250].artwork,
              dimensions_studs: null,
              geometry_status: "unknown",
              placement_compatibility: "unsupported",
              placement_reason: "No verified geometry",
            },
            {
              ...entry(998),
              decorated: true,
              artwork: catalogEntries[250].artwork,
              rgb: "invalid",
            },
          ],
        });
      return original(input, options);
    });
    renderWithQuery(<MosaicCreator />);
    await openCollections();
    browse("Patterns (theme 900)");
    await screen.findByLabelText(/Tile 999 ·/);
    expect(piece(999)).toBeDisabled();
    expect(piece(999)).not.toBeChecked();
    expect(piece(998)).toBeDisabled();
    expect(piece(998)).not.toBeChecked();
    expect(piece(999)).toHaveAccessibleDescription(
      expect.stringContaining("No verified geometry"),
    );
    expect(piece(999)).toHaveAccessibleDescription(
      expect.stringContaining("Geometry: unknown"),
    );
    expect(piece(998)).toHaveAccessibleDescription(
      expect.stringContaining("Color RGB unknown or invalid"),
    );
    click("Select All");
    await waitFor(() =>
      expect(
        screen.queryByText("Updating matching pieces…"),
      ).not.toBeInTheDocument(),
    );
    close();
  });

  it("clamps the copy limit for a smaller baseplate and keeps an invalid draft on blur until corrected", async () => {
    renderWithQuery(<MosaicCreator />);
    await choosePieces();
    await choosePhoto();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("48 × 48 studs"));
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    fireEvent.click(screen.getByLabelText("Limit repeated pieces"));
    const cap = screen.getByLabelText("Maximum copies per part and color");
    expect(cap).toHaveValue(30);
    expect(cap).toHaveAttribute("min", "1");
    expect(cap).toHaveAttribute("max", "2304");
    fireEvent.change(cap, { target: { value: "2000" } });
    fireEvent.click(screen.getByLabelText("32 × 32 studs"));
    expect(cap).toHaveValue(1024);
    fireEvent.change(cap, { target: { value: "" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.blur(cap);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a whole number from 1 to 1024.",
    );
    expect(cap).toHaveValue(null);
    expect(cap).not.toHaveFocus();
    expect(cap).toHaveAttribute("aria-invalid", "true");
    expect(payloads()).toEqual([]);
    vi.useFakeTimers();
    fireEvent.change(cap, { target: { value: "37" } });
    await act(async () => vi.advanceTimersByTimeAsync(300));
    const caps = () =>
      cropUploads().map((params) => params.get("max_copies_per_part"));
    expect(caps()).toEqual(["37"]);
    fireEvent.click(screen.getByLabelText("Increase maximum copies"));
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(caps()).toEqual(["37", "38"]);
    fireEvent.click(screen.getByLabelText("Decrease maximum copies"));
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(caps()).toEqual(["37", "38", "37"]);
    fireEvent.click(screen.getByLabelText("Limit repeated pieces"));
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(caps()).toEqual(["37", "38", "37", null]);
    fireEvent.click(screen.getByLabelText("Limit repeated pieces"));
    expect(screen.getByRole("spinbutton")).toHaveValue(37);
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(caps()).toEqual(["37", "38", "37", null, "37"]);
  });

  it("serializes fill strategy edits and uses the latest strategy and repetition cap after an obsolete result", async () => {
    renderWithQuery(<MosaicCreator />);
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    const toolbar = within(
      screen.getByRole("group", { name: "Mosaic controls" }),
    );
    const strategy = toolbar.getByRole("combobox", { name: "Fill strategy" });
    expect(strategy).toHaveValue("balanced");
    await choosePieces();
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    await screen.findByRole("group", { name: /stud mosaic/ });
    expect(toolbar.getByRole("combobox", { name: "Fill strategy" })).toBe(
      strategy,
    );
    strategy.focus();
    expect(cropUploads()[0].get("fill_strategy")).toBe("balanced");
    const original = vi.mocked(fetch).getMockImplementation()!;
    const finishes: ((response: Response) => void)[] = [];
    vi.mocked(fetch).mockImplementation(async (input, options) =>
      new URL(String(input)).pathname === "/v1/mosaics"
        ? new Promise<Response>((resolve) => finishes.push(resolve))
        : original(input, options),
    );
    vi.useFakeTimers();
    fireEvent.change(strategy, { target: { value: "fewer_pieces" } });
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(cropUploads()[1].get("fill_strategy")).toBe("fewer_pieces");
    expect(strategy).toBeEnabled();
    expect(
      screen.getByRole("option", { name: "Fewer 1×1 pieces" }),
    ).toHaveValue("fewer_1x1_tiles");
    fireEvent.change(strategy, { target: { value: "fewer_1x1_tiles" } });
    fireEvent.click(screen.getByLabelText("Limit repeated pieces"));
    fireEvent.change(screen.getByRole("spinbutton"), {
      target: { value: "12" },
    });
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(finishes).toHaveLength(1);
    await act(async () => finishes[0](json({ ...mosaicJson, id: "obsolete" })));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(fetch).not.toHaveBeenCalledWith(
      expect.stringContaining("/obsolete/bricklink"),
      expect.anything(),
    );
    expect(cropUploads()).toHaveLength(3);
    expect(cropUploads()[2].get("fill_strategy")).toBe("fewer_1x1_tiles");
    expect(cropUploads()[2].get("max_copies_per_part")).toBe("12");
    await act(async () => finishes[1](json({ ...mosaicJson, id: "latest" })));
    expect(strategy).toHaveFocus();
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/latest/bricklink"),
      expect.anything(),
    );
  });

  it("retains upload validation and retries processing failure with the same image", async () => {
    const original = vi.mocked(fetch).getMockImplementation()!;
    let attempts = 0;
    vi.mocked(fetch).mockImplementation(async (input, options) =>
      new URL(String(input)).pathname === "/v1/mosaics" && ++attempts === 1
        ? ({
            ok: false,
            status: 422,
            json: async () => ({
              detail: "Selected pieces cannot cover this baseplate.",
            }),
          } as Response)
        : original(input, options),
    );
    renderWithQuery(<MosaicCreator />);
    await choosePieces();
    await choosePhoto();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Selected pieces cannot cover this baseplate.",
    );
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    expect(
      screen.getByRole("combobox", { name: "Fill strategy" }),
    ).toBeEnabled();
    fireEvent.click(
      within(screen.getByRole("main")).getByRole("button", {
        name: "Retry generation",
      }),
    );
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    await screen.findByRole("group", { name: /stud mosaic/ });
    expect(
      screen.queryByRole("button", { name: "Retry generation" }),
    ).toBeNull();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(imageInput()).toBeEnabled();
    fireEvent.change(imageInput(), {
      target: {
        files: [
          new File(["invalid"], "replacement.gif", { type: "image/gif" }),
        ],
      },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Choose a JPEG, PNG or WebP image.",
    );
    fireEvent.click(screen.getByRole("radio", { name: "Green" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Choose a JPEG, PNG or WebP image.",
    );
    expect(
      screen.queryByRole("button", { name: "Retry generation" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    expect(
      within(screen.getByRole("tabpanel", { name: "Mosaic" })).getByRole(
        "group",
        { name: /stud mosaic/ },
      ),
    ).toBeVisible();
    for (const text of [
      "Help",
      "Export details",
      "Generate a mosaic to prepare XML.",
    ])
      expect(screen.queryByText(text)).not.toBeInTheDocument();
  });
  it("uses the held selection token when settings return to the in-flight snapshot", async () => {
    const original = vi.mocked(fetch).getMockImplementation()!;
    let finishSelection!: (response: Response) => void;
    vi.mocked(fetch).mockImplementation(async (input, options) =>
      new URL(String(input)).pathname === "/v1/mosaics/selections"
        ? new Promise<Response>((resolve) => {
            finishSelection = resolve;
          })
        : original(input, options),
    );
    renderWithQuery(<MosaicCreator />);
    await choosePieces();
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    await waitFor(() => expect(finishSelection).toBeDefined());
    fireEvent.click(screen.getByRole("radio", { name: "Green" }));
    fireEvent.click(screen.getByRole("radio", { name: "White" }));
    await act(async () => finishSelection(json({ id: "original-token" })));
    await screen.findByRole("group", { name: /stud mosaic/ });
    expect(payloads()).toHaveLength(1);
    expect(cropUploads().map((params) => params.get("selection_id"))).toEqual([
      "original-token",
    ]);
  });

  it("uploads the original image once after simultaneous input changes and leaves settings editable while pending", async () => {
    const original = vi.mocked(fetch).getMockImplementation()!;
    let finish!: (response: Response) => void;
    vi.mocked(fetch).mockImplementation(async (input, options) =>
      new URL(String(input)).pathname === "/v1/mosaics"
        ? new Promise<Response>((resolve) => {
            finish = resolve;
          })
        : original(input, options),
    );
    renderWithQuery(<MosaicCreator />);
    await choosePieces();
    const photo = await choosePhoto();
    fireEvent.click(screen.getByLabelText("48 × 48 studs"));
    await waitFor(() => expect(finish).toBeDefined());
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    expect(
      screen.queryByRole("button", { name: /generate mosaic/i }),
    ).toBeNull();
    expect(screen.getByRole("button", { name: /^Collections/ })).toBeEnabled();
    expect(screen.getByLabelText("Limit repeated pieces")).toBeEnabled();
    expect(screen.getByLabelText("32 × 32 studs")).toBeEnabled();
    const upload = vi
      .mocked(fetch)
      .mock.calls.find(
        ([input]) => new URL(String(input)).pathname === "/v1/mosaics",
      )!;
    const url = new URL(String(upload[0]));
    expect(url.searchParams.get("selection_id")).toBe("selection-token");
    expect(url.searchParams.get("width")).toBe("48");
    expect(url.searchParams.get("height")).toBe("48");
    expect(url.searchParams.has("allowed")).toBe(false);
    expect(url.searchParams.has("max_copies_per_part")).toBe(false);
    expect(upload[1]?.body).toBe(photo);
    await act(async () => finish(json(mosaicJson)));
    await screen.findByRole("group", { name: /stud mosaic/ });
    expect(payloads()).toHaveLength(1);
    expect(cropUploads()).toHaveLength(1);
    expect(imageInput()).toBeEnabled();
  });

  it.each(["repetition", "cap", "size"])(
    "invalidates ready XML after a %s edit before another clipboard write",
    async (setting) => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal("isSecureContext", true);
      vi.stubGlobal("navigator", { clipboard: { writeText } });
      const original = vi.mocked(fetch).getMockImplementation()!;
      vi.mocked(fetch).mockImplementation(async (input, options) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith("/bricklink"))
          return json({
            mosaic_id: "demo",
            mapped_pieces: 2,
            total_pieces: 2,
            mapped_rows: 2,
            total_rows: 2,
            mapping_version: "exact",
            items: [{ part_id: "part0", color_id: 0, quantity: 2 }],
            omissions: [],
            sources: [],
          });
        if (url.pathname.endsWith("bricklink.xml"))
          return new Response("<INVENTORY>exact XML</INVENTORY>");
        return original(input, options);
      });
      renderWithQuery(<MosaicCreator />);
      await choosePieces();
      await choosePhoto();
      fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
      if (setting === "cap")
        fireEvent.click(screen.getByLabelText("Limit repeated pieces"));
      fireEvent.click(screen.getByRole("tab", { name: "Buying List" }));
      const buying = within(
        screen.getByRole("tabpanel", { name: "Buying List" }),
      );
      const copy = () => buying.getByRole("button", { name: "Copy XML" });
      await waitFor(() => expect(copy()).toBeEnabled());
      fireEvent.click(copy());
      await screen.findByText("XML copied to clipboard");
      if (setting === "repetition") {
        fireEvent.change(imageInput(), {
          target: {
            files: [new File(["bad"], "bad.png", { type: "image/png" })],
          },
        });
        await act(async () => decoding.get("blob:bad.png")!.fail());
        expect(screen.getByRole("alert")).toHaveTextContent(
          "Choose a valid JPEG, PNG or WebP image.",
        );
        fireEvent.click(screen.getByRole("tab", { name: "Buying List" }));
        fireEvent.click(copy());
        expect(writeText.mock.calls).toEqual([
          ["<INVENTORY>exact XML</INVENTORY>"],
          ["<INVENTORY>exact XML</INVENTORY>"],
        ]);
      }
      fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
      if (setting === "repetition")
        fireEvent.click(screen.getByLabelText("Limit repeated pieces"));
      if (setting === "cap")
        fireEvent.change(screen.getByRole("spinbutton"), {
          target: { value: "37" },
        });
      if (setting === "size")
        fireEvent.click(screen.getByLabelText("48 × 48 studs"));
      fireEvent.click(screen.getByRole("tab", { name: "Buying List" }));
      expect(copy()).toBeDisabled();
      expect(
        screen.queryByText("XML copied to clipboard"),
      ).not.toBeInTheDocument();
      fireEvent.click(copy());
      expect(writeText).toHaveBeenCalledTimes(setting === "repetition" ? 2 : 1);
      fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
      expect(
        screen.getByRole("group", { name: /stud mosaic/ }),
      ).toBeInTheDocument();
    },
  );

  it("switches projection without changing selections, regenerating the mosaic, or invalidating ready XML", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("isSecureContext", true);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const original = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, options) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/bricklink"))
        return json({
          mosaic_id: "demo",
          mapped_pieces: 2,
          total_pieces: 2,
          mapped_rows: 2,
          total_rows: 2,
          mapping_version: "exact",
          items: [{ part_id: "part0", color_id: 0, quantity: 2 }],
          omissions: [],
          sources: [],
        });
      if (url.pathname.endsWith("bricklink.xml"))
        return new Response("<INVENTORY>unchanged</INVENTORY>");
      return original(input, options);
    });
    renderWithQuery(<MosaicCreator />);
    await choosePieces();
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    await screen.findByRole("group", { name: /stud mosaic/ });
    const copy = screen.getByRole("button", {
      name: "Copy XML",
      hidden: true,
    });
    await waitFor(() => expect(copy).toBeEnabled());
    const collections = screen.getByRole("button", {
      name: /^Collections/,
    }).textContent;
    fireEvent.click(screen.getByRole("button", { name: "Isometric" }));
    expect(
      within(screen.getByRole("group", { name: /stud mosaic/ })).getAllByRole(
        "button",
      ),
    ).toHaveLength(1);
    expect(copy).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Top" }));
    expect(
      within(screen.getByRole("group", { name: /stud mosaic/ })).getAllByRole(
        "button",
      ),
    ).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: /^Collections/ }).textContent,
    ).toBe(collections);
    fireEvent.click(copy);
    await screen.findByText("XML copied to clipboard");
    expect(writeText).toHaveBeenCalledWith("<INVENTORY>unchanged</INVENTORY>");
    expect(payloads()).toHaveLength(1);
    expect(
      vi
        .mocked(fetch)
        .mock.calls.filter(([input]) =>
          new URL(String(input)).pathname.endsWith("/bricklink"),
        ),
    ).toHaveLength(1);
  });

  it("keeps output tab keyboard navigation without another generation", async () => {
    renderWithQuery(<MosaicCreator />);
    await choosePieces();
    await choosePhoto();
    fireEvent.click(screen.getByRole("tab", { name: "Mosaic" }));
    const board = await screen.findByRole("group", { name: /stud mosaic/ });
    const reconstruction = screen.getByRole("tab", {
      name: "Mosaic",
    });
    reconstruction.focus();
    fireEvent.keyDown(reconstruction, { key: "ArrowRight" });
    const buying = screen.getByRole("tab", { name: "Buying List" });
    expect(buying).toHaveFocus();
    expect(buying).toHaveAttribute("aria-selected", "true");
    expect(
      screen.getByRole("table", { name: "Parts list" }),
    ).toBeInTheDocument();
    fireEvent.keyDown(buying, { key: "Home" });
    expect(screen.getByRole("tab", { name: "Image" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Image" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.keyDown(screen.getByRole("tab", { name: "Image" }), {
      key: "ArrowRight",
    });
    const brush = screen.getByRole("tab", { name: "Brush" });
    expect(brush).toHaveFocus();
    fireEvent.keyDown(brush, { key: "ArrowRight" });
    expect(reconstruction).toHaveFocus();
    expect(screen.getByRole("group", { name: /stud mosaic/ })).toBe(board);
    expect(payloads()).toHaveLength(1);
  });
  it.each([
    "desktop to mobile",
    "mobile to desktop",
    "nested mobile",
    "touch mobile",
    "wide touch",
  ])(
    "declares a modal and restores visible focus after %s dismissal",
    async (route) => {
      let desktop = route === "desktop to mobile" || route === "wide touch";
      const coarse = route === "touch mobile" || route === "wide touch";
      const listeners = new Set<() => void>();
      const media = {
        get matches() {
          return desktop;
        },
        addEventListener: (_event: string, listener: () => void) =>
          listeners.add(listener),
        removeEventListener: (_event: string, listener: () => void) =>
          listeners.delete(listener),
      };
      vi.stubGlobal("matchMedia", (query: string) => {
        if (query === "(min-width: 60rem)") return media;
        const alternatives = query.split(",").map((feature) => feature.trim());
        return {
          matches:
            (coarse && alternatives.includes("(pointer: coarse)")) ||
            (!desktop && alternatives.includes("(width < 60rem)")),
        };
      });
      const original = vi.mocked(fetch).getMockImplementation()!;
      vi.mocked(fetch).mockImplementation(async (input, options) =>
        new URL(String(input)).pathname === "/v1/catalog/parts"
          ? json({
              revision: "focus",
              entries: [entry(0)],
              total: 1,
              offset: 0,
              limit: 200,
            })
          : original(input, options),
      );
      renderWithQuery(<MosaicCreator />);
      await screen.findByRole("button", { name: "Collections" });
      const settings = screen.getByRole("button", { name: "Settings" });
      if (!desktop) fireEvent.click(settings);
      fireEvent.click(screen.getByRole("button", { name: /^Collections/ }));
      const dialog = await screen.findByRole("dialog", { name: "Collections" });
      expect(dialog).toHaveAttribute("aria-modal", "true");
      const initialFocus =
        route === "desktop to mobile"
          ? within(dialog).getByRole("searchbox", {
              name: "Search theme collections",
            })
          : within(dialog).getByRole("heading", { name: "Collections" });
      await waitFor(() => expect(initialFocus).toHaveFocus());
      if (route === "desktop to mobile" || route === "mobile to desktop")
        act(() => {
          desktop = !desktop;
          listeners.forEach((listener) => listener());
        });
      fireEvent.keyDown(dialog, { key: "Escape" });
      await waitFor(() =>
        expect(
          screen.queryByRole("dialog", { name: "Collections" }),
        ).not.toBeInTheDocument(),
      );
      if (route === "desktop to mobile") {
        await waitFor(() => expect(settings).toHaveFocus());
        expect(
          screen.queryByRole("dialog", { name: "Settings" }),
        ).not.toBeInTheDocument();
      } else {
        await waitFor(() =>
          expect(
            screen.getByRole("button", { name: /^Collections/ }),
          ).toHaveFocus(),
        );
        if (route === "nested mobile" || route === "touch mobile") {
          const drawer = screen.getByRole("dialog", { name: "Settings" });
          fireEvent.keyDown(drawer, { key: "Escape" });
          await waitFor(() => expect(settings).toHaveFocus());
        } else
          expect(
            screen.queryByRole("dialog", { name: "Settings" }),
          ).not.toBeInTheDocument();
      }
      expect(payloads()).toEqual([]);
    },
  );
});
