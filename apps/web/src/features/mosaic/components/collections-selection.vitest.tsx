import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { BrickFamily, CollectionKey } from "../lib/mosaic-types";
import {
  CollectionsExplorer,
  type SelectedEntry,
} from "./collections-explorer";
import { useBasicSelection } from "./basic-selection";
import { useCollectionsWidth } from "./use-collections-width";

function entry(
  part: string,
  family: BrickFamily,
  size: [number, number],
  color = 4,
): SelectedEntry {
  return {
    originScope: "basic",
    part_id: part,
    color_id: color,
    part_name: `Part ${part}`,
    color_name: color === 4 ? "Red" : "Blue",
    element_id: null,
    element_ids: [],
    rgb: color === 4 ? "C91A09" : "0055BF",
    ldraw_color_id: color,
    category_id: 1,
    category_name: "Pieces",
    brick_family: family,
    dimensions_studs: size,
    height_ldu: 8,
    geometry_status: "verified",
    geometry_reason: null,
    placement_compatibility: "supported",
    placement_reason: null,
    bottom_connection: "stud",
    top_connection: "flat",
    decorated: false,
  };
}
const bricks = [
  entry("a", "bricks", [1, 2]),
  entry("b", "bricks", [2, 1], 1),
  entry("c", "bricks", [1, 4]),
  entry("d", "bricks", [2, 12], 1),
];
const tiles = [entry("t", "tiles", [1, 1])];
const decorated = {
  ...entry("print", "tiles", [1, 1]),
  originScope: "theme:158" as const,
  decorated: true,
};
let catalog: SelectedEntry[];
const changed = vi.fn();
type SavedPreferences = Parameters<typeof useBasicSelection>[2];
function Harness({
  initial = [],
  preferences,
}: {
  initial?: SelectedEntry[];
  preferences?: SavedPreferences;
}) {
  const sizing = useCollectionsWidth();
  const revision = useRef(0);
  const [selection, setSelection] = useState(initial);
  const [theme, setTheme] = useState<CollectionKey>("basic");
  const [open, setOpen] = useState(true);
  function onChange(update: (current: SelectedEntry[]) => SelectedEntry[]) {
    setSelection((current) => {
      const next = update(current);
      changed(next.map((item) => `${item.part_id}:${item.color_id}`));
      return next;
    });
  }
  const basic = useBasicSelection(onChange, revision, preferences, selection);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open Collections</button>
      <output aria-label="Selection">
        {selection.map((item) => `${item.part_id}:${item.color_id}`).join(",")}
      </output>
      {open && (
        <CollectionsExplorer
          sizing={sizing}
          basic={basic}
          selection={selection}
          selectionRevision={revision}
          browsedTheme={theme}
          onBrowseTheme={setTheme}
          onClose={() => setOpen(false)}
          restoreFocus={() => {}}
        />
      )}
    </>
  );
}
const json = (data: unknown) =>
  new Response(JSON.stringify(data), {
    headers: { "Content-Type": "application/json" },
  });
function response(url: URL) {
  if (url.pathname.endsWith("/themes"))
    return json({
      revision: "r",
      entries: [
        {
          theme_id: 158,
          name: "Star Wars",
          path: "Star Wars",
          parent_id: null,
          ready_count: 1,
        },
      ],
    });
  const all =
    url.searchParams.get("collections") === "basic"
      ? catalog.filter(
          (item) => item.brick_family === url.searchParams.get("brick_family"),
        )
      : [decorated];
  const offset = Number(url.searchParams.get("offset"));
  return json({
    revision: "r",
    entries: all.slice(offset, offset + 200),
    total: all.length,
    offset,
    limit: 200,
  });
}
async function open(
  initial: SelectedEntry[] = [],
  preferences?: SavedPreferences,
) {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <Harness initial={initial} preferences={preferences} />
    </QueryClientProvider>,
  );
  await screen.findByRole("treeitem", { name: "Star Wars (theme 158)" });
}
function browse(name: string) {
  fireEvent.click(
    within(screen.getByRole("treeitem", { name })).getByRole("button", {
      name: new RegExp(`^${name.split(" (")[0]}`),
    }),
  );
}
const checkbox = (name: string) => screen.getByRole("checkbox", { name });
const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const selected = () =>
  fireEvent.click(screen.getByRole("tab", { name: "Selected" }));
const selection = () => screen.getByLabelText("Selection").textContent;
const partRequests = () =>
  vi
    .mocked(fetch)
    .mock.calls.map(([input]) => new URL(String(input)))
    .filter(
      (url) =>
        url.pathname.endsWith("/parts") && url.searchParams.has("brick_family"),
    );
beforeEach(() => {
  changed.mockClear();
  catalog = [...bricks, ...tiles];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => response(new URL(String(input)))),
  );
});
afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
});

it("restores only the last 50 collection edits with their tile selections and color preferences", () => {
  const tileColors = Array.from({ length: 51 }, (_, color) =>
    entry("t", "tiles", [1, 1], color),
  );
  const { result } = renderHook(function useTileSelection() {
    const [selection, setSelection] = useState<SelectedEntry[]>([]);
    const revision = useRef(0);
    const basic = useBasicSelection(setSelection, revision, {}, selection);
    return { basic, selection };
  });
  for (const tile of tileColors) {
    act(() =>
      result.current.basic.update("tiles", tileColors, {
        sizes: ["1x1"],
        colors: [tile.color_id],
      }),
    );
  }

  function expectTile(tile: SelectedEntry) {
    expect(result.current.selection).toEqual([tile]);
    expect(result.current.basic.preferences.tiles).toEqual({
      sizes: ["1x1"],
      colors: [tile.color_id],
    });
  }
  for (const tile of tileColors.slice(0, -1).reverse()) {
    act(() => result.current.basic.travel("undo"));
    expectTile(tile);
  }
  expect(result.current.basic.canUndo).toBe(false);
  for (const tile of tileColors.slice(1)) {
    act(() => result.current.basic.travel("redo"));
    expectTile(tile);
  }
  expect(result.current.basic.canRedo).toBe(false);
});

it("starts with no Basic sizes and valid regular colors checked, then selects only observed size/color combinations", async () => {
  catalog.push(
    { ...entry("bad", "bricks", [1, 8]), rgb: "invalid" },
    {
      ...entry("unsupported", "bricks", [1, 10]),
      placement_compatibility: "unsupported",
    },
  );
  await open();
  expect(
    screen.getByText("Choose a Basic family to select sizes and colors."),
  ).toBeInTheDocument();
  expect(partRequests()).toHaveLength(0);
  const parent = screen.getByRole("treeitem", { name: "basic" });
  parent.focus();
  fireEvent.keyDown(parent, { key: "ArrowRight" });
  const family = screen.getByRole("treeitem", { name: "Bricks" });
  expect(family).toHaveFocus();
  fireEvent.keyDown(family, { key: "Enter" });
  await screen.findByRole("checkbox", { name: "1 × 2" });
  expect(
    within(screen.getByRole("group", { name: "Sizes" }))
      .getAllByRole("checkbox")
      .map((item) => item.closest("label")?.textContent?.trim()),
  ).toEqual(["1 × 2", "1 × 4", "2 × 12"]);
  within(screen.getByRole("group", { name: "Sizes" }))
    .getAllByRole("checkbox")
    .forEach((item) => expect(item).not.toBeChecked());
  expect(checkbox("Red (4)")).toBeChecked();
  expect(checkbox("Blue (1)")).toBeChecked();
  expect(changed).not.toHaveBeenCalled();
  fireEvent.click(checkbox("1 × 2"));
  expect(selection()).toBe("a:4,b:1");
  fireEvent.click(checkbox("1 × 4"));
  expect(selection()).toBe("a:4,b:1,c:4");
  fireEvent.click(checkbox("Red (4)"));
  expect(selection()).toBe("b:1");
  fireEvent.click(checkbox("2 × 12"));
  expect(selection()).toBe("b:1,d:1");
  fireEvent.click(checkbox("1 × 2"));
  expect(selection()).toBe("d:1");
  expect(screen.queryByRole("article")).not.toBeInTheDocument();
  expect(partRequests()).toHaveLength(1);
});

it("defaults to regular and opaque glitter or speckled colors and applies finish edits within the current family", async () => {
  const special = [
    [47, "Trans-Clear"],
    [117, "Glitter Trans-Clear"],
    [1055, "Opal Trans-Clear"],
    [294, "Glow In Dark Trans"],
    [21, "Glow In Dark Opaque"],
    [1143, "Glitter Milky White"],
    [75, "Speckle Black-Copper"],
    [179, "Flat Silver"],
    [334, "Chrome Gold"],
    [297, "Pearl Gold"],
    [82, "Metallic Gold"],
  ] as const;
  catalog.push(
    ...special.map(([id, name]) => ({
      ...entry("finish", "bricks", [1, 2], id),
      color_name: name,
    })),
  );
  await open([tiles[0]]);
  browse("Bricks");
  const trans = await screen.findByRole("checkbox", {
    name: "All translucent colors",
  });
  expect(trans).not.toBeChecked();
  const metallic = checkbox("All metallic, chrome and pearl colors");
  const glow = checkbox("All glow in the dark colors");
  expect(metallic).not.toBeChecked();
  expect(glow).not.toBeChecked();
  expect(checkbox("All regular colors")).toBeChecked();
  expect(checkbox("All glitter and speckled colors")).toBeChecked();
  fireEvent.click(checkbox("1 × 2"));
  const initial = selection()!.split(",");
  expect(initial).toEqual(["t:4", "a:4", "b:1", "finish:1143", "finish:75"]);
  fireEvent.click(metallic);
  fireEvent.click(glow);
  expect(selection()!.split(",")).toEqual([
    ...initial,
    "finish:179",
    "finish:334",
    "finish:297",
    "finish:82",
    "finish:21",
  ]);
  fireEvent.click(metallic);
  fireEvent.click(glow);
  fireEvent.click(checkbox("Opal Trans-Clear (1055)"));
  expect(trans).toBePartiallyChecked();
  expect(selection()!.split(",")).toEqual([...initial, "finish:1055"]);
  fireEvent.click(trans);
  expect(trans).toBeChecked();
  expect(selection()!.split(",")).toHaveLength(initial.length + 4);
  browse("Tiles");
  await screen.findByRole("checkbox", { name: "1 × 1" });
  expect(
    screen.queryByRole("checkbox", { name: "All translucent colors" }),
  ).toBeNull();
  click("Close Collections");
  click("Open Collections");
  browse("Bricks");
  expect(checkbox("All translucent colors")).toBeChecked();
  fireEvent.click(checkbox("All translucent colors"));
  expect(selection()!.split(",")).toEqual(initial);
});

it("groups shade modifiers once, preserves finish priority, and opts in by shade or swatch", async () => {
  const shades = [
    [6, "Brown", "583927"],
    [70, "Reddish Brown", "582A12"],
    [86, "Light Brown", "7C503A"],
    [151, "Very Light Bluish Gray", "E6E3E0"],
    [1088, "Medium Brown", "755945"],
    [351, "Medium Dark Pink", "F785B1"],
    [308, "Dark Brown", "352100"],
    [33, "Trans-Dark Blue", "0020A0"],
    [148, "Pearl Dark Gray", "575857"],
  ] as const;
  catalog.push(
    ...shades.map(([id, name, rgb]) => ({
      ...entry("shade", "bricks", [1, 2], id),
      color_name: name,
      rgb,
    })),
  );
  await open();
  browse("Bricks");
  await screen.findByRole("checkbox", { name: "Brown (6)" });
  function labels(group: string) {
    return within(
      checkbox(`All ${group.toLowerCase()} colors`).closest("fieldset")!,
    )
      .getAllByRole("checkbox")
      .slice(1)
      .map((item) => item.closest("label")?.textContent?.trim());
  }
  expect(labels("Regular")).toEqual([
    "Brown (6)",
    "Reddish Brown (70)",
    "Red (4)",
    "Blue (1)",
  ]);
  expect(labels("Light")).toEqual([
    "Very Light Bluish Gray (151)",
    "Light Brown (86)",
  ]);
  expect(labels("Medium")).toEqual([
    "Medium Brown (1088)",
    "Medium Dark Pink (351)",
  ]);
  expect(labels("Dark")).toEqual(["Dark Brown (308)"]);
  expect(labels("Translucent")).toEqual(["Trans-Dark Blue (33)"]);
  expect(labels("Metallic, chrome and pearl")).toEqual([
    "Pearl Dark Gray (148)",
  ]);
  for (const label of ["light", "medium", "dark"])
    expect(checkbox(`All ${label} colors`)).not.toBeChecked();
  fireEvent.click(checkbox("1 × 2"));
  expect(selection()).toBe("a:4,b:1,shade:6,shade:70");
  fireEvent.click(checkbox("All light colors"));
  fireEvent.click(checkbox("Medium Brown (1088)"));
  expect(checkbox("All medium colors")).toBePartiallyChecked();
  expect(selection()).toBe(
    "a:4,b:1,shade:6,shade:70,shade:86,shade:151,shade:1088",
  );
});

it("restores explicit special finishes and historical all-color family preferences", async () => {
  for (const family of ["tiles", "bricks"] as const) {
    catalog.push(
      { ...entry("clear", family, [1, 1], 47), color_name: "Trans-Clear" },
      { ...entry("brown", family, [1, 1], 86), color_name: "Light Brown" },
      { ...entry("gold", family, [1, 1], 297), color_name: "Pearl Gold" },
      {
        ...entry("glow", family, [1, 1], 21),
        color_name: "Glow In Dark Opaque",
      },
    );
  }
  await open([], {
    tiles: { sizes: [], colors: [47, 297, 21, 86] },
    bricks: { sizes: [], colors: null },
  });
  browse("Tiles");
  expect(
    await screen.findByRole("checkbox", { name: "Trans-Clear (47)" }),
  ).toBeChecked();
  expect(checkbox("Red (4)")).not.toBeChecked();
  fireEvent.click(checkbox("1 × 1"));
  expect(selection()).toBe("clear:47,brown:86,gold:297,glow:21");
  browse("Bricks");
  expect(
    await screen.findByRole("checkbox", { name: "Trans-Clear (47)" }),
  ).toBeChecked();
  expect(checkbox("Red (4)")).toBeChecked();
  expect(checkbox("Pearl Gold (297)")).toBeChecked();
  expect(checkbox("Glow In Dark Opaque (21)")).toBeChecked();
  expect(checkbox("Light Brown (86)")).toBeChecked();
});

it("loads every page before exposing controls and keeps selection atomic when a later page fails, then retries and caches the family", async () => {
  catalog = Array.from({ length: 205 }, (_, index) =>
    entry(`long${index}`, "bricks", index % 2 ? [2, 12] : [12, 2]),
  );
  catalog.push(...tiles);
  const original = vi.mocked(fetch).getMockImplementation()!;
  let finish!: (value: Response) => void;
  vi.mocked(fetch).mockImplementation(async (input, options) =>
    new URL(String(input)).searchParams.get("offset") === "200"
      ? new Promise<Response>((resolve) => {
          finish = resolve;
        })
      : original(input, options),
  );
  await open([tiles[0]]);
  browse("Bricks");
  await waitFor(() => expect(finish).toBeDefined());
  expect(
    screen.getByText("Loading family sizes and colors…"),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("group", { name: "Sizes" }),
  ).not.toBeInTheDocument();
  expect(selection()).toBe("t:4");
  await act(async () => finish(new Response("{}", { status: 500 })));
  await screen.findByRole("button", { name: "Retry family" });
  expect(selection()).toBe("t:4");
  vi.mocked(fetch).mockImplementation(original);
  click("Retry family");
  fireEvent.click(await screen.findByRole("checkbox", { name: "2 × 12" }));
  expect(selection()?.split(",")).toEqual([
    "t:4",
    ...Array.from({ length: 205 }, (_, index) => `long${index}:4`),
  ]);
  const requests = partRequests().length;
  browse("Tiles");
  await screen.findByRole("checkbox", { name: "1 × 1" });
  browse("Bricks");
  expect(checkbox("2 × 12")).toBeChecked();
  expect(partRequests()).toHaveLength(requests + 1);
});

it("keeps existing picks when parallel family pages span two catalog revisions", async () => {
  catalog = Array.from({ length: 405 }, (_, i) =>
    entry(String(i), "bricks", [1, 1]),
  );
  vi.mocked(fetch).mockImplementation(async (input) => {
    const url = new URL(String(input));
    const result = response(url);
    if (url.searchParams.get("offset") !== "400") return result;
    return json({ ...(await result.json()), revision: "replacement" });
  });
  await open([tiles[0]]);
  browse("Bricks");
  await screen.findByRole("button", { name: "Retry family" });
  expect(
    screen.queryByRole("group", { name: "Sizes" }),
  ).not.toBeInTheDocument();
  expect(selection()).toBe("t:4");
});

it("preserves independent family preferences through themes and reopening, and summary clears reset sizes while retaining colors", async () => {
  await open();
  browse("Bricks");
  fireEvent.click(await screen.findByRole("checkbox", { name: "Blue (1)" }));
  fireEvent.click(checkbox("1 × 2"));
  browse("Tiles");
  fireEvent.click(await screen.findByRole("checkbox", { name: "1 × 1" }));
  browse("Star Wars (theme 158)");
  fireEvent.change(await screen.findByLabelText("Search parts and colors"), {
    target: { value: "irrelevant" },
  });
  browse("Bricks");
  expect(checkbox("1 × 2")).toBeChecked();
  expect(checkbox("Blue (1)")).not.toBeChecked();
  click("Close Collections");
  click("Open Collections");
  browse("Bricks");
  expect(checkbox("1 × 2")).toBeChecked();
  expect(checkbox("Blue (1)")).not.toBeChecked();
  selected();
  expect(screen.getByLabelText("Bricks selected pieces")).toHaveTextContent(
    "1 part/color combinations",
  );
  expect(screen.getByLabelText("Tiles selected pieces")).toHaveTextContent(
    "1 part/color combinations",
  );
  expect(screen.queryByRole("article")).not.toBeInTheDocument();
  click("Edit Bricks");
  expect(screen.getByRole("tab", { name: "Browse" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(checkbox("1 × 2")).toBeChecked();
  selected();
  click("Clear Bricks");
  expect(selection()).toBe("t:4");
  click("Edit Tiles");
  expect(checkbox("1 × 1")).toBeChecked();
  selected();
  click("Clear picks from Basic");
  expect(selection()).toBe("");
  expect(screen.getByRole("button", { name: "Browse pieces" })).toHaveFocus();
  click("Undo collection change");
  expect(selection()).toBe("t:4");
  click("Close Collections");
  click("Open Collections");
  click("Redo collection change");
  expect(selection()).toBe("");
  click("Undo collection change");
  selected();
  click("Edit Tiles");
  expect(checkbox("1 × 1")).toBeChecked();
  selected();
  click("Clear picks from Basic");
  expect(
    screen.getByRole("button", { name: "Redo collection change" }),
  ).toBeDisabled();
  fireEvent.click(screen.getByRole("tab", { name: "Browse" }));
  browse("Bricks");
  expect(checkbox("1 × 2")).not.toBeChecked();
  expect(checkbox("Blue (1)")).not.toBeChecked();
  browse("Tiles");
  expect(checkbox("1 × 1")).not.toBeChecked();
  expect(checkbox("Red (4)")).toBeChecked();
});

it("keeps Selected cards and Clear matching scoped to decorated picks while Basic family summaries and origin chips remain intact", async () => {
  const outdated = {
    ...decorated,
    part_id: "old",
    part_name: "Part old",
    rgb: "invalid",
    placement_compatibility: "review" as const,
  };
  await open([bricks[0], decorated, outdated]);
  const browseTab = screen.getByRole("tab", { name: "Browse" });
  browseTab.focus();
  fireEvent.keyDown(browseTab, { key: "ArrowRight" });
  const selectedTab = screen.getByRole("tab", { name: "Selected" });
  expect(selectedTab).toHaveFocus();
  fireEvent.keyDown(selectedTab, { key: "Home" });
  expect(browseTab).toHaveFocus();
  fireEvent.keyDown(browseTab, { key: "ArrowRight" });
  expect(screen.queryByLabelText("Surface")).not.toBeInTheDocument();
  expect(changed).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Bricks selected pieces")).toHaveTextContent(
    "1 part/color combinations",
  );
  expect(screen.getAllByRole("article")).toHaveLength(2);
  expect(checkbox("Part old · Red (old:4)")).toBeEnabled();
  fireEvent.click(checkbox("Part old · Red (old:4)"));
  expect(checkbox("Part print · Red (print:4)")).toHaveFocus();
  fireEvent.change(screen.getByLabelText("Search parts and colors"), {
    target: { value: "print" },
  });
  await screen.findByText("1–1 of 1 part/color combinations");
  click("Clear matching");
  expect(selection()).toBe("a:4");
  expect(
    screen.getByRole("button", { name: "Clear picks from Basic" }),
  ).toHaveTextContent("Basic · 1");
  expect(
    screen.queryByText(/Clear matching removes decorated picks/),
  ).not.toBeInTheDocument();
  click("Clear picks from Basic");
  expect(selection()).toBe("");
});

it("does not let late family loads select pieces or overwrite another family's edits", async () => {
  const original = vi.mocked(fetch).getMockImplementation()!;
  let finish!: (value: Response) => void;
  vi.mocked(fetch).mockImplementation(async (input, options) =>
    new URL(String(input)).searchParams.get("brick_family") === "bricks"
      ? new Promise<Response>((resolve) => {
          finish = resolve;
        })
      : original(input, options),
  );
  await open();
  browse("Bricks");
  await waitFor(() => expect(finish).toBeDefined());
  browse("Tiles");
  fireEvent.click(await screen.findByRole("checkbox", { name: "1 × 1" }));
  await act(async () =>
    finish(
      json({
        revision: "r",
        entries: bricks,
        total: bricks.length,
        offset: 0,
        limit: 200,
      }),
    ),
  );
  expect(selection()).toBe("t:4");
  browse("Bricks");
  expect(checkbox("1 × 2")).not.toBeChecked();
  fireEvent.click(checkbox("1 × 2"));
  expect(selection()).toBe("t:4,a:4,b:1");
  browse("Tiles");
  fireEvent.click(checkbox("1 × 1"));
  expect(selection()).toBe("a:4,b:1");
});

it("cancels a stale decorated bulk add when a Basic checkbox changes the selection", async () => {
  const original = vi.mocked(fetch).getMockImplementation()!;
  let themeRequests = 0;
  let finish!: (value: Response) => void;
  vi.mocked(fetch).mockImplementation(async (input, options) => {
    const url = new URL(String(input));
    if (url.searchParams.get("collections") === "theme:158") {
      themeRequests++;
      if (themeRequests > 1)
        return new Promise<Response>((resolve) => {
          finish = resolve;
        });
    }
    return original(input, options);
  });
  await open();
  browse("Star Wars (theme 158)");
  await screen.findByRole("checkbox", { name: "Part print · Red (print:4)" });
  click("Select All");
  await waitFor(() => expect(finish).toBeDefined());
  browse("Tiles");
  fireEvent.click(await screen.findByRole("checkbox", { name: "1 × 1" }));
  await act(async () =>
    finish(
      json({
        revision: "r",
        entries: [decorated],
        total: 1,
        offset: 0,
        limit: 200,
      }),
    ),
  );
  expect(selection()).toBe("t:4");
});

it("removes off-page decorated picks and clears every matching selected page without fetching or changing Basic summaries", async () => {
  const picks = Array.from({ length: 302 }, (_, index) => ({
    ...decorated,
    part_id: `print${index}`,
    part_name: index === 0 ? "Keeper" : `Matching print ${index}`,
  }));
  await open([bricks[0], ...picks]);
  selected();
  const summary = screen.getByRole("status");
  expect(summary).toHaveTextContent("1–200 of 302 part/color combinations");
  const requests = vi.mocked(fetch).mock.calls.length;
  click("Load more pieces");
  expect(summary).toHaveTextContent("1–302 of 302 part/color combinations");
  fireEvent.click(checkbox("Matching print 301 · Red (print301:4)"));
  expect(
    screen.queryByRole("checkbox", {
      name: "Matching print 301 · Red (print301:4)",
    }),
  ).not.toBeInTheDocument();
  expect(checkbox("Matching print 300 · Red (print300:4)")).toBeChecked();
  const search = screen.getByLabelText("Search parts and colors");
  search.focus();
  fireEvent.change(search, { target: { value: "Mat" } });
  fireEvent.change(search, { target: { value: "Matching" } });
  expect(screen.getByRole("status")).toBe(summary);
  expect(summary).toHaveTextContent("Loading catalog…");
  await waitFor(() =>
    expect(summary).toHaveTextContent("1–200 of 300 part/color combinations"),
  );
  expect(search).toHaveFocus();
  click("Clear matching");
  expect(selection()).toBe("a:4,print0:4");
  expect(summary).toHaveTextContent("No matching combinations.");
  expect(screen.getByLabelText("Bricks selected pieces")).toHaveTextContent(
    "1 part/color combinations",
  );
  expect(vi.mocked(fetch).mock.calls).toHaveLength(requests);
  click("Clear filters");
  expect(
    await screen.findByRole("checkbox", { name: "Keeper · Red (print0:4)" }),
  ).toBeChecked();
  click("Undo collection change");
  expect(selection()!.split(",")).toEqual([
    "a:4",
    ...picks.slice(0, -1).map((item) => `${item.part_id}:4`),
  ]);
  expect(
    screen.getByRole("button", { name: "Clear picks from Star Wars" }),
  ).toHaveTextContent("301");
});

it("keeps a scrolled-away pick focused and tabs to its logical neighbor across the window boundary", async () => {
  const picks = Array.from({ length: 834 }, (_, index) => ({
    ...decorated,
    part_id: String(index),
    part_name: `Print ${index}`,
  }));
  await open(picks);
  selected();
  const grid = screen.getAllByRole("article")[0].parentElement!;
  const scroller = grid.parentElement!;
  // jsdom has no layout. Supply two columns and a two-row viewport.
  Object.defineProperty(grid, "clientWidth", { value: 280 });
  Object.defineProperty(scroller, "clientHeight", { value: 400 });
  scroller.style.overflowY = "auto";
  grid.style.gridAutoRows = "188px";
  grid.style.rowGap = "12px";
  vi.spyOn(grid, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, -scroller.scrollTop, 280, 0),
  );
  fireEvent(window, new Event("resize"));
  const pick = (n: number) => checkbox(`Print ${n} · Red (${n}:4)`);
  const original = pick(2);
  act(() => original.focus());

  scroller.scrollTop = 10000;
  fireEvent.scroll(scroller);
  expect(screen.getAllByRole("article").length).toBeLessThan(60);
  expect(pick(100)).toBeChecked();
  expect(original).toHaveFocus();
  expect(screen.queryByLabelText("Print 3 · Red (3:4)")).toBeNull();
  const details = (n: number) =>
    screen.getByRole("button", {
      name: `Details for part ${n}, Red (color 4)`,
    });
  act(() => details(2).focus());
  fireEvent.keyDown(details(2), { key: "Tab" });
  expect(pick(3)).toHaveFocus();
  fireEvent.keyDown(pick(3), { key: "Tab", shiftKey: true });
  expect(details(2)).toHaveFocus();

  scroller.scrollTop = 0;
  fireEvent.scroll(scroller);
  expect(details(2)).toHaveFocus();
  expect(selection()?.split(",")).toHaveLength(834);
});

it("exposes unavailable details without selecting the piece and restores a filtered theme search", async () => {
  const unsupported = {
    ...decorated,
    placement_compatibility: "unsupported",
    placement_reason: "No verified attachment",
  };
  const original = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementation(async (input, opts) =>
    new URL(String(input)).pathname.endsWith("/parts")
      ? json({
          revision: "r",
          entries: [unsupported],
          total: 1,
          offset: 0,
          limit: 200,
        })
      : original(input, opts),
  );
  await open();
  const search = screen.getByLabelText("Search theme collections");
  fireEvent.change(search, { target: { value: "nothingmatches" } });
  expect(screen.getByText("No matching themes.")).toHaveAttribute(
    "role",
    "status",
  );
  click("Clear theme search");
  expect(search).toHaveFocus();
  browse("Star Wars (theme 158)");
  const choice = await screen.findByRole("checkbox", {
    name: "Part print · Red (print:4)",
  });
  expect(choice).toBeDisabled();
  click("Details for part print, Red (color 4)");
  expect(
    screen.getByRole("dialog", { name: "Part print · Red (print:4)" }),
  ).toHaveTextContent("No verified attachment");
  click("Close details");
  expect(selection()).toBe("");
});

it("keeps cached family choices usable offline and explains an uncached family until reconnection", async () => {
  await open();
  browse("Bricks");
  await screen.findByRole("checkbox", { name: "1 × 2" });
  act(() => onlineManager.setOnline(false));
  expect(await screen.findByText(/Showing cached family sizes/)).toBeVisible();
  fireEvent.click(checkbox("1 × 2"));
  expect(selection()).toBe("a:4,b:1");
  browse("Tiles");
  expect(await screen.findByText(/Family catalog offline/)).toBeVisible();
  expect(screen.queryByText("Loading family sizes and colors…")).toBeNull();
  act(() => onlineManager.setOnline(true));
  expect(await screen.findByRole("checkbox", { name: "1 × 1" })).toBeEnabled();
});
