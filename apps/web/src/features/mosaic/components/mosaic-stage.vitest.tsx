import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { MosaicResponse, TileCatalogEntry } from "../lib/mosaic-types";
import { MosaicView } from "./mosaic-view";

const mosaic: MosaicResponse = {
  id: "keyboard",
  width: 3,
  height: 1,
  baseplate_rgb: "F4F4F5",
  render_revision: "r1",
  asset_base_url: "",
  piece_count: 3,
  catalog_entries: [],
  cells: [
    { placement_id: "a", p: "part0", c: 0 },
    { placement_id: "b", p: "part1", c: 1 },
    { placement_id: "c", p: "part2", c: 2 },
  ],
  placements: [0, 1, 2].map((x) => ({
    id: String.fromCharCode(97 + x),
    p: `part${x}`,
    c: x,
    x,
    y: 0,
    width: 1,
    height: 1,
    rotation: 0,
    z: 0,
    height_ldu: 8,
    top_connection: "flat",
  })),
};
afterEach(cleanup);

it("provides one board tab stop, moves between pieces with arrows and bounds keys, and restores focus after inspection", async () => {
  render(
    <MosaicView mosaic={mosaic} catalog={{ revision: "r1", entries: [] }} />,
  );
  const pieces = within(
    screen.getByRole("group", { name: /stud mosaic/ }),
  ).getAllByRole("button");
  expect(pieces.map((piece) => piece.tabIndex)).toEqual([0, -1, -1]);
  pieces[0].focus();
  fireEvent.keyDown(pieces[0], { key: "ArrowRight" });
  expect(pieces[1]).toHaveFocus();
  expect(pieces.map((piece) => piece.tabIndex)).toEqual([-1, 0, -1]);
  fireEvent.keyDown(pieces[1], { key: "End" });
  expect(pieces[2]).toHaveFocus();
  fireEvent.keyDown(pieces[2], { key: "ArrowRight" });
  expect(pieces[2]).toHaveFocus();
  fireEvent.keyDown(pieces[2], { key: "Home" });
  expect(pieces[0]).toHaveFocus();
  fireEvent.keyDown(pieces[0], { key: "ArrowDown" });
  expect(pieces[0]).toHaveFocus();
  fireEvent.keyDown(pieces[0], { key: "ArrowRight" });
  expect(pieces[1]).toHaveFocus();
  // Native buttons retain Enter/Space activation; inspect the focused piece.
  expect(pieces[1].tagName).toBe("BUTTON");
  expect(pieces[1]).toHaveAttribute("type", "button");
  fireEvent.click(pieces[1]);
  expect(screen.getByRole("dialog", { name: "part1" })).toHaveTextContent(
    "(2, 1)",
  );
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(pieces[1]).toHaveFocus());
  fireEvent.keyDown(pieces[1], { key: "ArrowLeft" });
  expect(pieces[0]).toHaveFocus();
  expect(screen.queryByText("Inspect pieces")).not.toBeInTheDocument();
  expect(screen.queryByText(/Top view of/)).not.toBeInTheDocument();
});

it("keeps the board keyboard reachable when replacement placements have different identities", () => {
  const view = render(
    <MosaicView mosaic={mosaic} catalog={{ revision: "r1", entries: [] }} />,
  );
  const first = within(
    screen.getByRole("group", { name: /stud mosaic/ }),
  ).getAllByRole("button")[0];
  first.focus();
  fireEvent.keyDown(first, { key: "End" });
  view.rerender(
    <MosaicView
      mosaic={{
        ...mosaic,
        placements: mosaic.placements.map((piece) => ({
          ...piece,
          id: `new-${piece.id}`,
        })),
      }}
      catalog={{ revision: "r2", entries: [] }}
    />,
  );
  expect(
    within(screen.getByRole("group", { name: /stud mosaic/ }))
      .getAllByRole("button")
      .map((piece) => piece.tabIndex),
  ).toEqual([0, -1, -1]);
});

it("shows a corner plate's cutaway and three studs in both the board and inspection", () => {
  const corner: MosaicResponse = {
    ...mosaic,
    width: 2,
    height: 2,
    baseplate_rgb: "237841",
    piece_count: 1,
    cells: Array.from({ length: 4 }, () => ({
      placement_id: "a",
      p: "2420",
      c: 0,
    })),
    catalog_entries: [
      {
        part_id: "2420",
        color_id: 0,
        part_name: "2420",
        color_name: "Black",
        element_id: null,
        element_ids: [],
        rgb: "000000",
        ldraw_color_id: 0,
        category_id: 14,
        category_name: "Plates",
        dimensions_studs: [2, 2],
        height_ldu: 8,
        geometry_status: "verified",
        geometry_reason: null,
        placement_compatibility: "supported",
        placement_reason: null,
        bottom_connection: "stud",
        top_connection: "stud",
        shape_profile: {
          outline: [
            [0, 0],
            [2, 0],
            [2, 1],
            [1, 1],
            [1, 2],
            [0, 2],
          ],
          holes: [],
          studs: [
            [0.5, 0.5],
            [1.5, 0.5],
            [0.5, 1.5],
          ],
          surface: "flat",
        },
      },
    ],
    placements: [
      {
        ...mosaic.placements[0],
        p: "2420",
        width: 2,
        height: 2,
        top_connection: "stud",
      },
    ],
  };
  render(
    <MosaicView
      mosaic={corner}
      catalog={{ revision: "r1", entries: corner.catalog_entries }}
    />,
  );
  expect(
    screen.getByRole("group", { name: /stud mosaic/ }).firstElementChild,
  ).toHaveStyle({
    backgroundColor: "#237841",
  });
  const piece = screen.getByRole("button", {
    name: "Piece at column 1, row 1, 2 by 2 studs",
  });
  expect(piece).toHaveClass("bg-transparent");
  expect(piece.style.backgroundColor).toBe("");
  expect(piece.querySelector('path[fill-rule="evenodd"]')).toHaveAttribute(
    "d",
    "M0,0L2,0L2,1L1,1L1,2L0,2Z",
  );
  const studs = Array.from(piece.querySelectorAll('circle[r=".3"]'));
  expect(
    studs.map((stud) => [stud.getAttribute("cx"), stud.getAttribute("cy")]),
  ).toEqual([
    ["0.5", "0.5"],
    ["1.5", "0.5"],
    ["0.5", "1.5"],
  ]);
  fireEvent.click(piece);
  const detail = screen.getByRole("dialog", { name: "2420" });
  expect(detail.querySelector('path[fill-rule="evenodd"]')).toHaveAttribute(
    "d",
    "M0,0L2,0L2,1L1,1L1,2L0,2Z",
  );
  expect(detail.querySelectorAll('circle[r=".3"]')).toHaveLength(3);
  expect(
    within(detail).getByText("8 LDU (plate height), base at 0 LDU"),
  ).toBeVisible();
});

it("fits a rectangular board and navigates vertically using its actual column count", () => {
  const placements = Array.from({ length: 6 }, (_, index) => ({
    ...mosaic.placements[0],
    id: `cell${index}`,
    x: index % 3,
    y: Math.floor(index / 3),
  }));
  render(
    <MosaicView
      mosaic={{
        ...mosaic,
        height: 2,
        placements,
        cells: placements.map((piece) => ({
          p: piece.p,
          c: piece.c,
          placement_id: piece.id,
        })),
      }}
      catalog={{ revision: "r1", entries: [] }}
    />,
  );
  const board = screen.getByRole("group", {
    name: "3 by 2 stud mosaic",
  }).firstElementChild;
  expect(board).toHaveStyle({
    aspectRatio: "3 / 2",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    gridTemplateRows: "repeat(2, minmax(0, 1fr))",
  });
  const pieces = within(
    screen.getByRole("group", { name: /stud mosaic/ }),
  ).getAllByRole("button");
  pieces[1].focus();
  fireEvent.keyDown(pieces[1], { key: "ArrowDown" });
  expect(pieces[4]).toHaveFocus();
  fireEvent.keyDown(pieces[4], { key: "ArrowDown" });
  expect(pieces[4]).toHaveFocus();
  fireEvent.keyDown(pieces[4], { key: "ArrowUp" });
  expect(pieces[1]).toHaveFocus();
});

it("shows baseplate boundaries and joint coverage for the displayed multi-board mosaic", () => {
  const view = render(
    <MosaicView
      mosaic={{ ...mosaic, width: 96, height: 64, baseplate_size: 32 }}
      catalog={{ revision: "r1", entries: [] }}
    />,
  );
  const seams = screen.getByRole("img", { name: "Baseplate boundaries" });
  expect(screen.getByText(/weakest joint/)).toHaveTextContent(
    "0 of 32 stud edges on the weakest joint. 7 of 7 joints below the 50% target.",
  );
  expect(seams).toHaveAttribute("viewBox", "0 0 96 64");
  expect(
    Array.from(seams.querySelectorAll("line")).map((line) => [
      line.getAttribute("x1"),
      line.getAttribute("y1"),
      line.getAttribute("x2"),
      line.getAttribute("y2"),
    ]),
  ).toEqual([
    ["32", "0", "32", "64"],
    ["64", "0", "64", "64"],
    ["0", "32", "96", "32"],
  ]);
  expect(
    within(screen.getByRole("group", { name: /stud mosaic/ })).getAllByRole(
      "button",
    ),
  ).toHaveLength(3);
  view.rerender(
    <MosaicView
      mosaic={{ ...mosaic, width: 96, height: 64 }}
      catalog={{ revision: "r1", entries: [] }}
    />,
  );
  expect(screen.queryByText(/weakest joint/)).not.toBeInTheDocument();
  expect(
    screen.queryByRole("img", { name: "Baseplate boundaries" }),
  ).not.toBeInTheDocument();
});

it("uses the loaded catalog to measure a bridge missing from the mosaic snapshot", () => {
  const piece = { ...mosaic.placements[0], x: 31, width: 2 };
  const bridge: TileCatalogEntry = {
    part_id: piece.p,
    part_name: "Bridge",
    color_id: piece.c,
    color_name: "Black",
    dimensions_studs: [2, 1],
    element_id: null,
    element_ids: [],
    rgb: "000000",
    ldraw_color_id: null,
    category_id: null,
    category_name: null,
    height_ldu: 8,
    geometry_status: "verified",
    geometry_reason: null,
    placement_compatibility: "supported",
    placement_reason: null,
    bottom_connection: "stud",
    top_connection: "flat",
  };
  const cells = Array.from({ length: 64 * 32 }, (unused, index) => ({
    placement_id: index === 31 || index === 32 ? piece.id : String(index),
    p: piece.p,
    c: piece.c,
  }));
  render(
    <MosaicView
      mosaic={{
        ...mosaic,
        width: 64,
        height: 32,
        baseplate_size: 32,
        placements: [piece],
        cells,
      }}
      catalog={{ revision: "loaded", entries: [bridge] }}
    />,
  );
  expect(screen.getByText(/weakest joint/)).toHaveTextContent(
    "1 of 32 stud edges",
  );
});
