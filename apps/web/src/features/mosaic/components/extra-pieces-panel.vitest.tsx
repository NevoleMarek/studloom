import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { fetchPartCatalog } from "../lib/mosaic-api";
import { type ExtraPiece, type TileCatalogEntry } from "../lib/mosaic-types";
import { ExtraPiecesPanel } from "./extra-pieces-panel";

vi.mock("../lib/mosaic-api", () => ({
  CATALOG_PAGE_SIZE: 200,
  fetchPartCatalog: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const tile: TileCatalogEntry = {
  part_id: "3070b",
  part_name: "Tile 1 x 1",
  color_id: 4,
  color_name: "Red",
  element_id: null,
  element_ids: [],
  rgb: "C91A09",
  ldraw_color_id: 4,
  category_id: null,
  category_name: "Tiles",
  dimensions_studs: [1, 1],
  height_ldu: 8,
  geometry_status: "verified",
  geometry_reason: null,
  placement_compatibility: "supported",
  placement_reason: null,
  bottom_connection: "stud",
  top_connection: "flat",
};
const blue = { ...tile, color_id: 1, color_name: "Blue", rgb: "0055BF" };

function Harness({
  availableEntries,
  initialExtras,
}: {
  availableEntries: TileCatalogEntry[];
  initialExtras: ExtraPiece[];
}) {
  const [extras, setExtras] = useState(initialExtras);
  return (
    <>
      <output aria-label="Ordered quantity">
        {extras.reduce((total, row) => total + row.quantity, 0)}
      </output>
      <ExtraPiecesPanel
        extras={extras}
        onChange={setExtras}
        availableEntries={availableEntries}
      />
    </>
  );
}
function show(
  availableEntries: TileCatalogEntry[] = [],
  initialExtras: ExtraPiece[] = [],
) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Harness
        availableEntries={availableEntries}
        initialExtras={initialExtras}
      />
    </QueryClientProvider>,
  );
}
function open() {
  fireEvent.click(screen.getByRole("button", { name: "Add extra piece" }));
  return within(screen.getByRole("dialog"));
}

it("pages through exact part/color pairs and merges repeated additions", async () => {
  let finishPage!: () => void;
  const pageReady = new Promise<void>((resolve) => {
    finishPage = resolve;
  });
  vi.mocked(fetchPartCatalog).mockImplementation(
    async ({ offset = 0 } = {}) => {
      if (offset) await pageReady;
      return {
        entries: [offset ? blue : tile],
        total: 2,
        offset,
        revision: "one",
        limit: 1,
      };
    },
  );
  show();
  for (let i = 0; i < 2; i++) {
    const dialog = open();
    await dialog.findByRole("button", { name: /3070b · Red/ });
    const next = dialog.getByRole("button", { name: "Next" });
    next.focus();
    fireEvent.click(next);
    if (!i) {
      expect(next).toHaveFocus();
      expect(next).toHaveAttribute("aria-disabled", "true");
      expect(dialog.getByRole("navigation")).toHaveTextContent("1–1 of 2");
      finishPage();
    }
    const addBlue = await dialog.findByRole("button", { name: /3070b · Blue/ });
    expect(next).toHaveFocus();
    expect(next).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(addBlue);
  }
  expect(screen.getAllByRole("spinbutton")).toHaveLength(1);
  const qty = screen.getByRole("spinbutton", { name: /Quantity.*Blue/ });
  expect(qty).toHaveValue(2);
});

it("searches both catalog collections and offers matching local entries when offline", async () => {
  vi.mocked(fetchPartCatalog).mockRejectedValue(new Error("offline"));
  show([
    tile,
    blue,
    { ...blue, part_id: "ineligible", placement_compatibility: "review" },
  ]);
  const dialog = open();
  await dialog.findByText(/Catalog unavailable/);
  expect(fetchPartCatalog).toHaveBeenCalledWith({
    query: "",
    collections: ["basic", "printed"],
    offset: 0,
  });
  fireEvent.click(dialog.getByRole("button", { name: "Printed" }));
  await dialog.findByText("No matching pieces.");
  expect(fetchPartCatalog).toHaveBeenCalledWith({
    query: "",
    collections: ["printed"],
    offset: 0,
  });
  fireEvent.click(
    dialog.getByRole("button", { name: "Clear search and filters" }),
  );
  expect(dialog.getByRole("searchbox")).toHaveFocus();
  expect(dialog.getByRole("button", { name: "All" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  fireEvent.click(dialog.getByRole("button", { name: "Basic" }));
  fireEvent.change(dialog.getByRole("searchbox"), {
    target: { value: "blue" },
  });
  fireEvent.keyDown(dialog.getByRole("searchbox"), { key: "Enter" });
  fireEvent.click(await dialog.findByRole("button", { name: /3070b · Blue/ }));
  expect(screen.getByRole("spinbutton", { name: /Blue/ })).toHaveValue(1);
});

it("keeps an invalid quantity visible on commit until a valid correction updates the order", () => {
  show([], [{ entry: tile, quantity: 3 }]);
  const input = screen.getByRole("spinbutton");
  const ordered = screen.getByLabelText("Ordered quantity");
  for (const value of ["0", "", "2.5", "100000"]) {
    fireEvent.change(input, { target: { value } });
    expect(input).not.toHaveAttribute("aria-invalid", "true");
    fireEvent.blur(input);
    expect(input).toHaveValue(value === "" ? null : Number(value));
    expect(input).toHaveAccessibleDescription(
      "Enter a whole number from 1 to 99,999.",
    );
    expect(ordered).toHaveTextContent("3");
  }
  input.focus();
  fireEvent.change(input, { target: { value: "14" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(input).toHaveFocus();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(ordered).toHaveTextContent("14");
});

it("returns removal focus to the next piece, previous piece, then Add", () => {
  const green = { ...tile, color_id: 2, color_name: "Green" };
  show(
    [],
    [tile, blue, green].map((entry) => ({ entry, quantity: 1 })),
  );
  const remove = (color: string) =>
    screen.getByRole("button", { name: new RegExp(`Remove.*${color}`) });
  remove("Blue").focus();
  fireEvent.click(remove("Blue"));
  expect(remove("Green")).toHaveFocus();
  fireEvent.click(remove("Green"));
  expect(remove("Red")).toHaveFocus();
  fireEvent.click(remove("Red"));
  expect(screen.getByRole("button", { name: "Add extra piece" })).toHaveFocus();
});

it("bounds imported rows and keeps the preceding piece focused when the final page empties", () => {
  show(
    [],
    Array.from({ length: 26 }, (_, index) => ({
      entry: { ...tile, part_id: String(index), part_name: `Tile #${index}` },
      quantity: 2,
    })),
  );
  expect(screen.getAllByRole("spinbutton")).toHaveLength(25);
  const next = screen.getByRole("button", { name: "Next" });
  next.focus();
  fireEvent.click(next);
  expect(next).toHaveFocus();
  expect(next).toHaveAttribute("aria-disabled", "true");
  expect(screen.getAllByRole("spinbutton")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: /Remove Tile #25/ }));
  expect(screen.getByRole("button", { name: /Remove Tile #24/ })).toHaveFocus();
  expect(screen.getByLabelText("Ordered quantity")).toHaveTextContent("50");
});
