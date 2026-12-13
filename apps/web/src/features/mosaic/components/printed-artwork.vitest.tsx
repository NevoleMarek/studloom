import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type {
  MosaicPlacement,
  MosaicResponse,
  TileCatalogEntry,
} from "../lib/mosaic-types";
import { MosaicCreator } from "./mosaic-creator";
import { MosaicView } from "./mosaic-view";

const image = `/v1/catalog/artwork/${"a".repeat(64)}/3068bpr0376/0.png`;
const imageUrl = `${window.location.origin}${image}`;
const printed: TileCatalogEntry = {
  part_id: "3068bpr0376",
  color_id: 0,
  part_name: "Daily Prophet",
  color_name: "White",
  element_id: null,
  element_ids: [],
  rgb: "FFFFFF",
  ldraw_color_id: 15,
  category_id: 9,
  category_name: "Tiles Printed",
  dimensions_studs: [4, 4],
  height_ldu: 8,
  geometry_status: "verified",
  geometry_reason: null,
  placement_compatibility: "supported",
  placement_reason: null,
  bottom_connection: "stud",
  top_connection: "flat",
  decorated: true,
  artwork: {
    image_url: image,
    width: 4,
    height: 4,
    sample_width: 16,
    sample_height: 16,
    samples: Array(256).fill("FFFFFF"),
    orientation: "ldraw-x-right-z-up",
    license: "CC BY 4.0",
    sources: [
      {
        path: "parts/3068bpt7.dat",
        sha256: "b".repeat(64),
        author: "Evert-Jan Boer [ejboer]",
        license: "CC BY 4.0",
      },
    ],
  },
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each([0, 90, 180, 270] as const)(
  "shows the same printed image at %d degrees in the mosaic and details",
  (rotation) => {
    const mosaic: MosaicResponse = {
      id: "printed",
      width: 4,
      height: 4,
      baseplate_rgb: "F4F4F5",
      render_revision: "artwork",
      asset_base_url: "",
      piece_count: 1,
      placements: [
        {
          id: "print",
          p: printed.part_id,
          c: 0,
          x: 0,
          y: 0,
          width: 4,
          height: 4,
          rotation,
          z: 0,
          height_ldu: 8,
          top_connection: "flat",
        },
      ],
      cells: Array.from({ length: 16 }, () => ({
        p: printed.part_id,
        c: 0,
        placement_id: "print",
      })),
      catalog_entries: [printed],
    };
    render(
      <MosaicView
        mosaic={mosaic}
        catalog={{ revision: "artwork", entries: [printed] }}
      />,
    );
    const placement = screen.getByRole("button", {
      name: "Piece at column 1, row 1, 4 by 4 studs",
    });
    const artwork = within(placement).getByRole("img", {
      name: "Daily Prophet printed artwork",
    });
    expect(artwork).toHaveAttribute("src", imageUrl);
    expect(artwork).toHaveStyle({
      transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
      width: "100%",
      height: "100%",
    });
    fireEvent.click(placement);
    const detail = screen.getByRole("dialog");
    expect(within(detail).getByRole("img")).toHaveAttribute("src", imageUrl);
    expect(within(detail).getByRole("img")).toHaveStyle({
      transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
    });
    expect(detail).toHaveTextContent("LDraw · CC BY 4.0");
    expect(detail).toHaveTextContent("Evert-Jan Boer [ejboer]");
    expect(
      within(detail).getByRole("link", {
        name: "parts/3068bpt7.dat",
        hidden: true,
      }),
    ).toHaveAttribute(
      "href",
      "https://library.ldraw.org/library/official/parts/3068bpt7.dat",
    );
  },
);

it.each([90, 270] as MosaicPlacement["rotation"][])(
  "preserves a rectangular print's proportions at %d degrees",
  (rotation) => {
    const entry: TileCatalogEntry = {
      ...printed,
      dimensions_studs: [2, 4],
      artwork: {
        ...printed.artwork!,
        width: 2,
        height: 4,
        sample_width: 8,
        sample_height: 16,
        samples: Array(128).fill("FFFFFF"),
      },
    };
    const mosaic: MosaicResponse = {
      id: "rectangle",
      width: 4,
      height: 2,
      baseplate_rgb: "F4F4F5",
      render_revision: "artwork",
      asset_base_url: "",
      piece_count: 1,
      placements: [
        {
          id: "print",
          p: entry.part_id,
          c: 0,
          x: 0,
          y: 0,
          width: 4,
          height: 2,
          rotation,
          z: 0,
          height_ldu: 8,
          top_connection: "flat",
        },
      ],
      cells: Array.from({ length: 8 }, () => ({
        p: entry.part_id,
        c: 0,
        placement_id: "print",
      })),
      catalog_entries: [entry],
    };
    render(
      <MosaicView
        mosaic={mosaic}
        catalog={{ revision: "artwork", entries: [entry] }}
      />,
    );
    const artwork = screen.getByRole("img");
    const fallback = artwork.parentElement!.querySelector("canvas");
    fireEvent.error(artwork);
    expect(fallback).toBeVisible();
    expect(fallback).toHaveStyle({
      width: "50%",
      height: "200%",
      transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
    });
    expect(artwork).toHaveStyle({ opacity: "0" });
    fireEvent.load(artwork);
    expect(fallback).not.toBeInTheDocument();
    expect(artwork).toHaveStyle({
      width: "50%",
      height: "200%",
      transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
      opacity: "1",
    });
  },
);

it("searches decorated parts without changing selection and displays available artwork and unavailable reasons", async () => {
  const requests: URL[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/v1/catalog/themes")
        return {
          ok: true,
          json: async () => ({
            revision: "r",
            entries: [
              {
                theme_id: 1,
                name: "Printed theme",
                path: "Printed theme",
                parent_id: null,
                ready_count: 1,
              },
            ],
          }),
        } as Response;
      requests.push(url);
      const entries = [
        printed,
        {
          ...printed,
          part_id: "3068bpr0673",
          part_name: "Sirius wanted",
          artwork: null,
          artwork_reason: "No verified artwork source",
          placement_compatibility: "unsupported",
          placement_reason: "Unsupported placement geometry",
          rgb: null,
        },
      ].filter((item) =>
        item.part_name.includes(url.searchParams.get("q") ?? ""),
      );
      return {
        ok: true,
        json: async () => ({
          revision: "r",
          entries,
          total: entries.length,
          offset: 0,
          limit: 200,
        }),
      } as Response;
    }),
  );
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MosaicCreator />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: /^Collections/ }));
  fireEvent.click(
    await screen.findByRole("button", { name: /^Printed theme/ }),
  );
  fireEvent.click(
    await screen.findByRole("checkbox", { name: /Daily Prophet · White/ }),
  );
  const unavailable = await screen.findByRole("checkbox", {
    name: /Sirius wanted/,
  });
  expect(unavailable).toBeDisabled();
  expect(unavailable).not.toBeChecked();
  expect(unavailable).toHaveAccessibleDescription(
    expect.stringContaining(
      "Unsupported placement geometry · Color RGB unknown or invalid.",
    ),
  );
  const unavailableFace = unavailable.closest("label")!;
  expect(within(unavailableFace).getByText("Unavailable")).toBeVisible();
  expect(unavailableFace).not.toHaveTextContent(
    "Unsupported placement geometry",
  );
  expect(unavailableFace).not.toHaveTextContent("No verified artwork source");
  fireEvent.click(unavailableFace);
  expect(
    screen.getByRole("checkbox", { name: /Daily Prophet · White/ }),
  ).toBeChecked();
  expect(unavailable).toHaveAccessibleDescription(
    expect.stringContaining("Artwork unavailable: No verified artwork source"),
  );
  expect(unavailable.closest("article")).toHaveAttribute(
    "title",
    expect.stringContaining("Sirius wanted · White (3068bpr0673:0)"),
  );
  expect(screen.getByAltText("Daily Prophet printed artwork")).toHaveAttribute(
    "src",
    imageUrl,
  );
  const printedCheckbox = screen.getByRole("checkbox", {
    name: "Daily Prophet · White (3068bpr0376:0)",
  });
  const printedFace = printedCheckbox.closest("label")!;
  expect(within(printedFace).getByText("Daily Prophet")).toBeVisible();
  expect(printedFace).not.toHaveTextContent("3068bpr0376");
  expect(printedFace).not.toHaveTextContent("Generation-ready");
  expect(printedFace).not.toHaveTextContent("CC BY");
  expect(printedCheckbox).toHaveAccessibleDescription(
    expect.stringContaining(
      "Artwork: CC BY 4.0 · parts/3068bpt7.dat · Evert-Jan Boer [ejboer] · CC BY 4.0",
    ),
  );
  expect(printedCheckbox.closest("article")).toHaveAttribute(
    "title",
    expect.stringContaining("Daily Prophet · White (3068bpr0376:0)"),
  );
  expect(
    screen.getByRole("button", {
      name: "Details for part 3068bpr0376, White (color 0)",
    }),
  ).toBeVisible();
  fireEvent.change(screen.getByLabelText("Search parts and colors"), {
    target: { value: "Prophet" },
  });
  await screen.findByRole("checkbox", { name: /Daily Prophet · White/ });
  await waitFor(() =>
    expect(
      requests.some(
        (url) =>
          !url.searchParams.has("decorated") &&
          url.searchParams.get("q") === "Prophet",
      ),
    ).toBe(true),
  );
  expect(
    screen.getByRole("checkbox", { name: /Daily Prophet · White/ }),
  ).toBeChecked();
});

it("selects a solid Basic pair through native size and color controls without exposing piece cards", async () => {
  const solid: TileCatalogEntry = {
    ...printed,
    part_id: "3023",
    color_id: 42,
    part_name: "Plate 1 x 2 with Solid Stud Connections",
    color_name: "Teal",
    rgb: "008F9B",
    dimensions_studs: [1, 2],
    brick_family: "plates",
    decorated: false,
    artwork: null,
    geometry_reason: "Verified rectangular footprint",
  };
  const BrowserURL = globalThis.URL;
  vi.stubGlobal(
    "URL",
    class extends BrowserURL {
      static createObjectURL = () => "blob:solid-photo";
      static revokeObjectURL = () => {};
    },
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input)).pathname;
      if (path === "/v1/mosaics/solid/bricklink")
        return {
          ok: true,
          json: async () => ({
            mosaic_id: "solid",
            mapped_pieces: 1,
            total_pieces: 1,
            mapped_rows: 1,
            total_rows: 1,
            mapping_version: "exact",
            items: [{ part_id: "3023", color_id: 42, quantity: 1 }],
            omissions: [],
            sources: [],
          }),
        } as Response;
      if (path === "/v1/mosaics/solid/bricklink.xml")
        return new Response("<INVENTORY>solid pair</INVENTORY>");
      const data =
        path === "/v1/catalog/themes"
          ? { revision: "r", entries: [] }
          : path === "/v1/mosaics/selections"
            ? { id: "solid-selection" }
            : path === "/v1/mosaics"
              ? {
                  id: "solid",
                  width: 1,
                  height: 2,
                  baseplate_rgb: "FFFFFF",
                  render_revision: "r",
                  asset_base_url: "",
                  piece_count: 1,
                  placements: [
                    {
                      id: "p",
                      p: solid.part_id,
                      c: 42,
                      x: 0,
                      y: 0,
                      width: 1,
                      height: 2,
                      rotation: 0,
                      z: 0,
                      height_ldu: 8,
                      top_connection: "flat",
                    },
                  ],
                  cells: Array.from({ length: 2 }, () => ({
                    p: solid.part_id,
                    c: 42,
                    placement_id: "p",
                  })),
                  catalog_entries: [solid],
                }
              : {
                  revision: "r",
                  entries: [solid],
                  total: 1,
                  offset: 0,
                  limit: 200,
                };
      return { ok: true, json: async () => data } as Response;
    }),
  );
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MosaicCreator />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: /^Collections/ }));
  fireEvent.click(
    within(screen.getByRole("treeitem", { name: "Plates" })).getByRole(
      "button",
    ),
  );
  const size = await screen.findByRole("checkbox", { name: "1 × 2" });
  const color = screen.getByRole("checkbox", { name: "Teal (42)" });
  expect(size).not.toBeChecked();
  expect(color).toBeChecked();
  expect(screen.queryByRole("article")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("checkbox", { name: /Plate 1 x 2 with Solid/ }),
  ).not.toBeInTheDocument();
  fireEvent.click(within(size.closest("label")!).getByText("1 × 2"));
  expect(size).toBeChecked();
  fireEvent.click(screen.getByRole("tab", { name: "Selected" }));
  expect(screen.getByLabelText("Plates selected pieces")).toHaveTextContent(
    "1 part/color combinations",
  );
  expect(screen.queryByRole("article")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Edit Plates" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Teal (42)" }));
  fireEvent.click(screen.getByRole("tab", { name: "Selected" }));
  expect(screen.getByText("No pieces selected.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: "Browse" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Teal (42)" }));
  fireEvent.click(screen.getByRole("button", { name: "Close Collections" }));
  vi.stubGlobal(
    "Image",
    class {
      naturalWidth = 100;
      naturalHeight = 100;
      async decode() {}
    },
  );
  fireEvent.change(
    screen.getByLabelText("Choose image", { selector: "input" }),
    {
      target: {
        files: [new File(["photo"], "photo.png", { type: "image/png" })],
      },
    },
  );
  await waitFor(() =>
    expect(
      vi
        .mocked(fetch)
        .mock.calls.filter(
          ([input]) =>
            new URL(String(input)).pathname === "/v1/mosaics/selections",
        )
        .map(([, options]) => JSON.parse(String(options?.body))),
    ).toEqual([{ allowed: ["3023:42"] }]),
  );
  await screen.findByRole("group", { name: /stud mosaic/, hidden: true });
  await waitFor(() => {
    expect(
      vi
        .mocked(fetch)
        .mock.calls.some(
          ([input]) =>
            new URL(String(input)).pathname ===
            "/v1/mosaics/solid/bricklink.xml",
        ),
    ).toBe(true);
    expect(
      screen.getByRole("button", { name: "Copy XML", hidden: true }),
    ).toBeEnabled();
  });
});

it.each([
  ["Tile 1 x 1 with Padlock Print", "Padlock"],
  [
    "Tile 1 x 1 with Iron Man Armour, Hexagonal Arc Reactor Print",
    "Iron Man Armour, Hexagonal Arc Reactor",
  ],
  ["Plate 1 x 2 with Newspaper Pattern", "Newspaper"],
  ["Brick 1 x 2 with Newspaper", "Newspaper"],
  [
    "Tile Round 1 x 1 with Padlock Print",
    "Tile Round 1 x 1 with Padlock Print",
  ],
  ["Daily Prophet", "Daily Prophet"],
])(
  "shows the catalog label %s as %s while retaining exact identity",
  async (partName, displayName) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async (input: RequestInfo | URL) =>
          ({
            ok: true,
            json: async () =>
              new URL(String(input)).pathname === "/v1/catalog/themes"
                ? {
                    revision: "r",
                    entries: [
                      {
                        theme_id: 1,
                        name: "Printed theme",
                        path: "Printed theme",
                        parent_id: null,
                        ready_count: 1,
                      },
                    ],
                  }
                : {
                    revision: "r",
                    entries: [{ ...printed, part_name: partName }],
                    total: 1,
                    offset: 0,
                    limit: 200,
                  },
          }) as Response,
      ),
    );
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <MosaicCreator />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /^Collections/ }));
    fireEvent.click(
      await screen.findByRole("button", { name: /^Printed theme/ }),
    );
    const identity = `${partName} · White (3068bpr0376:0)`;
    const checkbox = await screen.findByRole("checkbox", { name: identity });
    expect(
      within(checkbox.closest("label")!).getByText(displayName),
    ).toBeVisible();
    expect(checkbox).toHaveAccessibleName(identity);
    expect(checkbox.closest("article")).toHaveAttribute(
      "title",
      expect.stringContaining(identity),
    );
    expect(checkbox.closest("label")).toHaveTextContent("4 × 4 studs");
    expect(screen.getByAltText(`${partName} printed artwork`)).toHaveAttribute(
      "src",
      imageUrl,
    );
  },
);
