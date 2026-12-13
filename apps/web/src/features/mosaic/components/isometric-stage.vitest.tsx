import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { MosaicResponse, TileCatalogEntry } from "../lib/mosaic-types";
import {
  buildIsometricScene,
  fitIsometric,
  project,
} from "./isometric-geometry";
import { MosaicView } from "./mosaic-view";

const snapshot = {
  part_id: "tile",
  color_id: 1,
  part_name: "Saved tile",
  rgb: "C91A09",
  shape_profile: null,
} as TileCatalogEntry;
const mosaic: MosaicResponse = {
  id: "saved",
  width: 3,
  height: 2,
  baseplate_rgb: "237841",
  baseplate_size: 32,
  render_revision: "r1",
  asset_base_url: "",
  piece_count: 6,
  catalog_entries: [snapshot],
  placements: Array.from({ length: 6 }, (_, i) => ({
    id: `p${i}`,
    p: "tile",
    c: 1,
    x: i % 3,
    y: Math.floor(i / 3),
    width: 1,
    height: 1,
    rotation: 0,
    z: 0,
    height_ldu: 8,
    top_connection: "flat",
  })),
  cells: Array.from({ length: 6 }, (_, i) => ({
    placement_id: `p${i}`,
    p: "tile",
    c: 1,
  })),
};
const catalog = {
  revision: "changed-live",
  entries: [{ ...snapshot, part_name: "New live name", rgb: "0000FF" }],
};
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("starts in Top, gives isometric one keyboard target using actual columns, and inspects the saved piece with focus restoration", async () => {
  render(<MosaicView mosaic={mosaic} catalog={catalog} />);
  const top = screen.getByRole("button", { name: "Top", pressed: true });
  const iso = screen.getByRole("button", { name: "Isometric", pressed: false });
  expect(
    within(screen.getByRole("group", { name: /stud mosaic/ })).getAllByRole(
      "button",
    ),
  ).toHaveLength(6);
  iso.focus();
  fireEvent.click(iso);
  expect(iso).toHaveFocus();
  const group = screen.getByRole("group", { name: "3 by 2 stud mosaic" });
  const [board] = within(group).getAllByRole("button");
  expect(within(group).getAllByRole("button")).toHaveLength(1);
  board.focus();
  fireEvent.keyDown(board, { key: "ArrowRight" });
  fireEvent.keyDown(board, { key: "ArrowDown" });
  expect(board).toHaveAccessibleName("Piece at column 2, row 2, 1 by 1 studs");
  fireEvent.keyDown(board, { key: "ArrowDown" });
  expect(board).toHaveAttribute("data-placement-id", "p4");
  fireEvent.click(board);
  expect(screen.getByRole("dialog", { name: "Saved tile" })).toHaveTextContent(
    "(2, 2)",
  );
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(board).toHaveFocus());
  fireEvent.keyDown(board, { key: "Home" });
  expect(board).toHaveAttribute("data-placement-id", "p0");
  fireEvent.keyDown(board, { key: "End" });
  expect(board).toHaveAttribute("data-placement-id", "p5");
  fireEvent.click(top);
  expect(
    within(screen.getByRole("group", { name: /stud mosaic/ })).getAllByRole(
      "button",
    ),
  ).toHaveLength(6);
});

it("renders saved colors and picks the visible isometric surface using CSS coordinates at high device pixel ratio", async () => {
  const callbacks: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    callbacks.push(cb);
    return callbacks.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.stubGlobal(
    "ImageData",
    class {
      readonly data: Uint8ClampedArray;
      readonly width: number;
      readonly height: number;
      constructor(data: Uint8ClampedArray, width: number, height: number) {
        this.data = data;
        this.width = width;
        this.height = height;
      }
    },
  );
  vi.stubGlobal("devicePixelRatio", 3);
  vi.spyOn(HTMLCanvasElement.prototype, "clientWidth", "get").mockReturnValue(
    300,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "clientHeight", "get").mockReturnValue(
    240,
  );
  vi.spyOn(
    HTMLCanvasElement.prototype,
    "getBoundingClientRect",
  ).mockReturnValue({ left: 100, top: 50, width: 300, height: 240 } as DOMRect);
  const putImageData = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    putImageData,
  } as unknown as CanvasRenderingContext2D);
  render(<MosaicView mosaic={mosaic} catalog={catalog} />);
  fireEvent.click(screen.getByRole("button", { name: "Isometric" }));
  act(() => {
    callbacks.splice(0).forEach((cb) => cb(0));
  });
  const scene = buildIsometricScene(mosaic, new Map([["tile:1", snapshot]]));
  const fit = fitIsometric(scene.bounds, 300, 240),
    p = project(2.5, 1.5, 0.4);
  const captured = putImageData.mock.calls.at(-1)![0] as ImageData;
  const pixelFit = fitIsometric(scene.bounds, captured.width, captured.height);
  const index =
    (Math.floor(p.y * pixelFit.scale + pixelFit.y) * captured.width +
      Math.floor(p.x * pixelFit.scale + pixelFit.x)) *
    4;
  const pixel = captured.data.slice(index, index + 3);
  // Saved C91A09 is red; the current live catalog is 0000FF blue.
  expect(pixel[0]).toBeGreaterThan(150);
  expect(pixel[1]).toBeLessThan(30);
  expect(pixel[2]).toBeLessThan(15);

  fireEvent.click(
    within(screen.getByRole("group", { name: /stud mosaic/ })).getByRole(
      "button",
    ),
    {
      detail: 1,
      clientX: 100 + p.x * fit.scale + fit.x,
      clientY: 50 + p.y * fit.scale + fit.y,
    },
  );
  expect(screen.getByRole("dialog", { name: "Saved tile" })).toHaveTextContent(
    "(3, 2)",
  );
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() =>
    expect(
      screen.getByRole("button", {
        name: "Piece at column 3, row 2, 1 by 1 studs",
      }),
    ).toHaveFocus(),
  );
});

it.each(["unavailable", "loaded"] as const)(
  "skips repeated size notifications and refreshes only changed artwork when the asset is %s",
  (asset) => {
    const callbacks = new Map<number, FrameRequestCallback>();
    let request = 0;
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      callbacks.set(++request, cb);
      return request;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => callbacks.delete(id));
    let resized = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    function paint() {
      act(() => {
        const queued = [...callbacks.values()];
        callbacks.clear();
        queued.forEach((cb) => cb(0));
      });
    }
    vi.stubGlobal(
      "ImageData",
      class {
        readonly data: Uint8ClampedArray;
        readonly width: number;
        readonly height: number;
        constructor(data: Uint8ClampedArray, width: number, height: number) {
          this.data = data;
          this.width = width;
          this.height = height;
        }
      },
    );
    const images: MockImage[] = [];
    class MockImage {
      crossOrigin = "";
      src = "";
      naturalWidth = 1;
      naturalHeight = 1;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() {
        images.push(this);
      }
      removeAttribute() {}
    }
    vi.stubGlobal("Image", MockImage);
    let cssWidth = 300;
    vi.spyOn(
      HTMLCanvasElement.prototype,
      "clientWidth",
      "get",
    ).mockImplementation(() => cssWidth);
    vi.spyOn(
      HTMLCanvasElement.prototype,
      "clientHeight",
      "get",
    ).mockReturnValue(240);
    const putImageData = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      putImageData,
      fillRect: () => {},
      drawImage: () => {},
      getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 255, 255]) }),
    } as unknown as CanvasRenderingContext2D);
    const savedPrint = {
      ...snapshot,
      artwork: {
        image_url: "/saved.svg",
        width: 1,
        height: 1,
        sample_width: 1,
        sample_height: 1,
        samples: ["FF0000"],
        sources: [],
        orientation: "ldraw-x-right-z-up",
        license: "CC BY 4.0",
      },
    };
    render(
      <MosaicView
        mosaic={{ ...mosaic, catalog_entries: [savedPrint] }}
        catalog={catalog}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Isometric" }));
    paint();
    expect(putImageData).toHaveBeenCalledTimes(1);
    // This notification may arrive after the explicit initial frame, or after canvas attribute writes.
    act(() => resized());
    paint();
    expect(putImageData).toHaveBeenCalledTimes(1);
    cssWidth = 360;
    act(() => resized());
    paint();
    expect(putImageData).toHaveBeenCalledTimes(2);
    act(() => {
      if (asset === "loaded") images[0].onload?.();
      else images[0].onerror?.();
    });
    paint();
    expect(putImageData).toHaveBeenCalledTimes(asset === "loaded" ? 3 : 2);
    // A changed source produces blue pixels; a failed source retains the red catalog samples.
    const frame = putImageData.mock.calls.at(-1)![0] as ImageData;
    const scene = buildIsometricScene(
      mosaic,
      new Map([["tile:1", savedPrint]]),
    );
    const fit = fitIsometric(scene.bounds, frame.width, frame.height),
      point = project(2.5, 1.5, 0.4);
    const index =
      (Math.floor(point.y * fit.scale + fit.y) * frame.width +
        Math.floor(point.x * fit.scale + fit.x)) *
      4;
    expect(frame.data[index + (asset === "loaded" ? 2 : 0)]).toBeGreaterThan(
      150,
    );
    expect(frame.data[index + (asset === "loaded" ? 0 : 2)]).toBe(0);
  },
);
