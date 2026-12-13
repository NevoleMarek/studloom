import { useState, useRef } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { CollectionKey } from "../lib/mosaic-types";
import {
  CollectionsExplorer,
  type SelectedEntry,
} from "./collections-explorer";
import { useBasicSelection } from "./basic-selection";
import { MosaicCreator } from "./mosaic-creator";
import { useCollectionsWidth } from "./use-collections-width";

const entry: SelectedEntry = {
  originScope: "theme:1",
  decorated: true,
  part_id: "3070b",
  color_id: 4,
  part_name: "Tile 1 x 1",
  color_name: "Red",
  element_id: null,
  element_ids: [],
  rgb: "C91A09",
  ldraw_color_id: 4,
  category_id: 1,
  category_name: "Tiles",
  dimensions_studs: [1, 1],
  geometry_status: "verified",
  geometry_reason: "Verified dimensions",
  placement_compatibility: "supported",
  placement_reason: "Rectangular part",
  height_ldu: 8,
  bottom_connection: "stud",
  top_connection: "flat",
};
const change = vi.fn();

function Harness() {
  const sizing = useCollectionsWidth();
  const revision = useRef(0);
  const [selection, setSelection] = useState([entry]);
  const [browsedTheme, setBrowsedTheme] = useState<CollectionKey>("theme:1");
  const onChange = (update: (current: SelectedEntry[]) => SelectedEntry[]) =>
    setSelection((current) => {
      const next = update(current);
      change(next);
      return next;
    });
  const basic = useBasicSelection(onChange, revision, undefined, selection);
  return (
    <div data-testid="workspace" style={sizing.style}>
      <CollectionsExplorer
        sizing={sizing}
        basic={basic}
        selection={selection}
        selectionRevision={revision}
        browsedTheme={browsedTheme}
        onBrowseTheme={setBrowsedTheme}
        onClose={vi.fn()}
        restoreFocus={vi.fn()}
      />
    </div>
  );
}

async function open(width = 2200) {
  vi.stubGlobal("innerWidth", width);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Harness />
    </QueryClientProvider>,
  );
  await screen.findByRole("checkbox", { name: /Tile 1 x 1/ });
}

const separator = () =>
  screen.getByRole("separator", { name: "Resize Collections" });
const width = () => Number(separator().getAttribute("aria-valuenow"));
const workspaceWidth = () =>
  screen.getByTestId("workspace").style.getPropertyValue("--collections-width");
function start(pointerId = 1, pointerType = "mouse") {
  const handle = separator();
  const captured = new Set<number>();
  handle.setPointerCapture = vi.fn((id) => captured.add(id));
  handle.hasPointerCapture = (id) => captured.has(id);
  handle.releasePointerCapture = vi.fn((id) => captured.delete(id));
  fireEvent.pointerDown(handle, {
    pointerId,
    pointerType,
    button: 0,
    clientX: 1528,
  });
  return handle;
}

beforeEach(() => {
  change.mockClear();
  vi.stubGlobal(
    "PointerEvent",
    class extends MouseEvent {
      pointerId: number;
      pointerType: string;
      constructor(type: string, options: PointerEventInit = {}) {
        super(type, options);
        this.pointerId = options.pointerId ?? 1;
        this.pointerType = options.pointerType ?? "mouse";
      }
    },
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (input: RequestInfo | URL) =>
        new Response(
          JSON.stringify(
            String(input).includes("themes")
              ? { revision: "test", entries: [] }
              : {
                  revision: "test",
                  entries: [entry],
                  total: 1,
                  offset: 0,
                  limit: 200,
                },
          ),
          {
            headers: { "content-type": "application/json" },
          },
        ),
    ),
  );
});
afterEach(() => {
  cleanup();
  document.documentElement.style.removeProperty("font-size");
  vi.unstubAllGlobals();
});

it("keeps the panel and workspace undocked with enlarged text until there is room for both", async () => {
  document.documentElement.style.fontSize = "20px";
  vi.stubGlobal("innerWidth", 1500);
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <MosaicCreator />
    </QueryClientProvider>,
  );
  await screen.findByRole("button", { name: "Collections" });
  fireEvent.click(screen.getByRole("button", { name: /^Collections/ }));
  const dialog = await screen.findByRole("dialog", { name: "Collections" });
  const shell = view.container.querySelector(".mosaic-shell");
  expect(shell).toHaveAttribute("data-collections-docked", "false");
  expect(dialog).toHaveAttribute("data-docked", "false");
  expect(screen.queryByRole("separator")).not.toBeInTheDocument();
  act(() => {
    vi.stubGlobal("innerWidth", 1540);
    fireEvent.resize(window);
  });
  expect(shell).toHaveAttribute("data-collections-docked", "true");
  expect(dialog).toHaveAttribute("data-docked", "true");
  expect(screen.queryByRole("separator")).not.toBeInTheDocument();
  act(() => {
    vi.stubGlobal("innerWidth", 1539);
    fireEvent.resize(window);
  });
  expect(shell).toHaveAttribute("data-collections-docked", "false");
  expect(dialog).toHaveAttribute("data-docked", "false");
  expect(screen.queryByRole("separator")).not.toBeInTheDocument();
});

it("previews the clamped drawer width while keeping the workspace at its committed size", async () => {
  await open();
  const handle = start();
  expect(handle).toHaveAttribute("aria-orientation", "vertical");
  expect(handle).toHaveAttribute("aria-valuemin", "720");
  expect(handle).toHaveAttribute("aria-valuemax", "1320");
  fireEvent.pointerMove(handle, { pointerId: 2, clientX: 0 });
  expect(width()).toBe(720);
  fireEvent.pointerMove(handle, { pointerId: 1, clientX: -1000 });
  await vi.waitFor(() => expect(width()).toBe(1320));
  expect(workspaceWidth()).toBe("720px");
  expect(screen.getByRole("dialog").style.width).toBe("1320px");
  fireEvent.pointerMove(handle, { pointerId: 1, clientX: 5000 });
  await vi.waitFor(() => expect(width()).toBe(720));
});

it.each(["release", "cancel", "lost capture", "window blur"])(
  "stops resizing after %s and leaves the selection intact",
  async (ending) => {
    await open();
    fireEvent.click(screen.getByRole("checkbox", { name: /Tile 1 x 1/ }));
    const handle = start();
    expect(handle.setPointerCapture).toHaveBeenCalledWith(1);
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 1400 });
    await vi.waitFor(() => expect(width()).toBe(848));
    expect(workspaceWidth()).toBe("720px");
    if (ending === "release")
      fireEvent.pointerUp(handle, { pointerId: 1, clientX: 1300 });
    if (ending === "cancel") fireEvent.pointerCancel(handle, { pointerId: 1 });
    if (ending === "lost capture")
      fireEvent.lostPointerCapture(handle, { pointerId: 1 });
    if (ending === "window blur") fireEvent.blur(window);
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 1100 });
    expect(width()).toBe(ending === "release" ? 948 : 848);
    expect(workspaceWidth()).toBe(ending === "release" ? "948px" : "848px");
    expect(handle.releasePointerCapture).toHaveBeenCalledWith(1);
    expect(
      screen.getByRole("checkbox", { name: /Tile 1 x 1/ }),
    ).not.toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: /Tile 1 x 1/ }));
    expect(change).toHaveBeenLastCalledWith([entry]);
  },
);

it("grows left with ArrowLeft, shrinks right with ArrowRight, and preserves the edited selection while clamping after viewport changes", async () => {
  await open();
  fireEvent.click(screen.getByRole("checkbox", { name: /Tile 1 x 1/ }));
  fireEvent.keyDown(separator(), { key: "ArrowLeft" });
  expect(width()).toBe(752);
  fireEvent.keyDown(separator(), { key: "ArrowRight" });
  expect(width()).toBe(720);
  const handle = start();
  fireEvent.pointerMove(handle, { pointerId: 1, clientX: 1000 });
  fireEvent.pointerUp(handle, { pointerId: 1, clientX: 1000 });
  expect(width()).toBe(1248);
  act(() => {
    vi.stubGlobal("innerWidth", 1472);
    fireEvent.resize(window);
  });
  expect(screen.queryByRole("separator")).not.toBeInTheDocument();
  expect(workspaceWidth()).toBe("720px");
  act(() => {
    vi.stubGlobal("innerWidth", 2200);
    fireEvent.resize(window);
  });
  expect(width()).toBe(1248);
  expect(
    screen.getByRole("checkbox", { name: /Tile 1 x 1/ }),
  ).not.toBeChecked();
});

it("removes the resize control in fullscreen mobile and keeps card selection usable", async () => {
  await open();
  const handle = start();
  act(() => {
    vi.stubGlobal("innerWidth", 390);
    fireEvent.resize(window);
  });
  expect(screen.queryByRole("separator")).not.toBeInTheDocument();
  expect(handle.releasePointerCapture).toHaveBeenCalledWith(1);
  fireEvent.click(screen.getByRole("checkbox", { name: /Tile 1 x 1/ }));
  fireEvent.click(screen.getByRole("checkbox", { name: /Tile 1 x 1/ }));
  expect(change).toHaveBeenLastCalledWith([entry]);
});

it.each(["touch", "mouse"])(
  "commits the final %s release without a preceding move",
  async (pointerType) => {
    await open();
    const handle = start(1, pointerType);
    fireEvent.pointerUp(handle, { pointerType, pointerId: 2, clientX: 1000 });
    expect(workspaceWidth()).toBe("720px");
    fireEvent.pointerUp(handle, { pointerType, pointerId: 1, clientX: 1000 });
    expect(workspaceWidth()).toBe("1248px");
    expect(handle.releasePointerCapture).toHaveBeenCalledTimes(1);
  },
);
