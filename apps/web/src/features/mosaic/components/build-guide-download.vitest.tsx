import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { MosaicResponse } from "../lib/mosaic-types";
import { BuildGuideDownload } from "./build-guide-download";
const createPdf = vi.hoisted(() => vi.fn());
vi.mock("./build-guide-pdf", () => ({ createBuildGuidePdf: createPdf }));
const photo = {
  file: new File(["photo"], "source.jpg", { type: "image/jpeg" }),
  crop: { x: 0.25, y: 0.1, width: 0.5, height: 0.8 },
};
const source: MosaicResponse = {
  id: "pdf",
  width: 32,
  height: 48,
  baseplate_rgb: "FFFFFF",
  render_revision: "1",
  asset_base_url: "",
  cells: [],
  placements: [],
  piece_count: 0,
  catalog_entries: [],
};
beforeEach(() => {
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
  vi.mocked(getContext, { partial: true }).mockReturnValue({ fillRect() {} });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  createPdf.mockReset();
});
it.each([
  { size: 32, initial: undefined, column: 1, row: 1 },
  { size: 48, initial: null, column: 1, row: 1 },
  { size: 48, initial: { x: 24, y: 24 }, column: 25, row: 25 },
])(
  "opens a $size-stud plate at column $column and row $row with saved start $initial",
  ({ size, initial, column, row }) => {
    render(
      <BuildGuideDownload
        mosaic={{ ...source, width: size, height: size }}
        initialStart={initial}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Build guide PDF" }));
    expect(screen.getByLabelText("Column")).toHaveValue(column);
    expect(screen.getByLabelText("Row")).toHaveValue(row);
  },
);
it("exports the keyboard-selected stud from the exact build snapshot", async () => {
  createPdf.mockResolvedValue(new Uint8Array([37, 80, 68, 70]));
  const createUrl = vi.fn(() => "blob:pdf");
  Object.defineProperty(URL, "createObjectURL", {
    value: createUrl,
    configurable: true,
  });
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});
  const extras = [
    {
      entry: {
        part_id: "3024",
        color_id: 4,
      } as MosaicResponse["catalog_entries"][number],
      quantity: 12,
    },
  ];
  render(<BuildGuideDownload mosaic={source} extras={extras} photo={photo} />);
  fireEvent.click(screen.getByRole("button", { name: "Build guide PDF" }));
  fireEvent.change(screen.getByRole("textbox", { name: /manual title/i }), {
    target: { value: "Midnight garden" },
  });
  fireEvent.change(screen.getByLabelText("Column"), {
    target: { value: "12" },
  });
  fireEvent.change(screen.getByLabelText("Row"), { target: { value: "30" } });
  fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
  await waitFor(() => expect(click).toHaveBeenCalledOnce());
  expect(createPdf).toHaveBeenCalledWith(
    source,
    { x: 11, y: 29 },
    expect.objectContaining({
      artworkTitle: "Midnight garden",
      extras,
      photo,
      signal: expect.any(AbortSignal),
    }),
  );
  expect(createUrl).toHaveBeenCalledOnce();
});
it("retains an invalid coordinate draft and the last committed marker until corrected", () => {
  render(<BuildGuideDownload mosaic={source} initialStart={{ x: 11, y: 1 }} />);
  fireEvent.click(screen.getByRole("button", { name: "Build guide PDF" }));
  const column = screen.getByRole("spinbutton", { name: "Column" });
  const marker = screen
    .getByRole("img", { name: /Starting point map/ })
    .querySelector("circle");
  for (const draft of ["", "33", "1.5"]) {
    fireEvent.change(column, { target: { value: draft } });
    fireEvent.blur(column);
    expect(column).toHaveValue(draft === "" ? null : Number(draft));
    expect(column).toHaveAccessibleDescription(
      "Enter a whole number from 1 to 32.",
    );
    expect(column).toBeInvalid();
    expect(marker).toHaveAttribute("cx", "11.5");
    fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
    expect(
      screen.queryByRole("button", { name: "Cancel download" }),
    ).toBeNull();
  }
  fireEvent.change(column, { target: { value: "3" } });
  fireEvent.blur(column);
  expect(column).toBeValid();
  expect(column).not.toHaveAttribute("aria-describedby");
  expect(marker).toHaveAttribute("cx", "2.5");
});

it("cancels an obsolete PDF and never downloads a stale build", async () => {
  let finish!: (value: Uint8Array) => void;
  createPdf.mockImplementation(
    () =>
      new Promise<Uint8Array>((resolve) => {
        finish = resolve;
      }),
  );
  const createUrl = vi.fn();
  Object.defineProperty(URL, "createObjectURL", {
    value: createUrl,
    configurable: true,
  });
  const { rerender } = render(<BuildGuideDownload mosaic={source} />);
  fireEvent.click(screen.getByRole("button", { name: "Build guide PDF" }));
  const title = screen.getByRole("textbox", {
    name: "Manual title (optional)",
  });
  fireEvent.change(title, { target: { value: "Portrait" } });
  fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Cancel download" }),
    ).toBeInTheDocument(),
  );
  await waitFor(() => expect(createPdf).toHaveBeenCalled());
  const signal = createPdf.mock.calls.at(-1)![2].signal;
  rerender(<BuildGuideDownload mosaic={source} disabled />);
  expect(signal.aborted).toBe(true);
  expect(title).not.toBeVisible();
  expect(
    screen.getByRole("button", { name: "Build guide PDF" }),
  ).toHaveAttribute("aria-expanded", "false");
  await act(async () => finish(new Uint8Array([1])));
  expect(createUrl).not.toHaveBeenCalled();
  rerender(<BuildGuideDownload mosaic={source} />);
  expect(title).toBeVisible();
  expect(title).toHaveValue("Portrait");
});
it("lets the user cancel an unfinished guide without downloading it", async () => {
  let finish!: (value: Uint8Array) => void;
  createPdf.mockImplementation(
    () =>
      new Promise<Uint8Array>((resolve) => {
        finish = resolve;
      }),
  );
  const createUrl = vi.fn();
  Object.defineProperty(URL, "createObjectURL", {
    value: createUrl,
    configurable: true,
  });
  render(<BuildGuideDownload mosaic={source} />);
  fireEvent.click(screen.getByRole("button", { name: "Build guide PDF" }));
  fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
  await waitFor(() => expect(createPdf).toHaveBeenCalled());
  const signal = createPdf.mock.calls[0][2].signal;
  fireEvent.click(screen.getByRole("button", { name: "Cancel download" }));
  expect(signal.aborted).toBe(true);
  await act(async () => finish(new Uint8Array([1])));
  expect(createUrl).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Download PDF" })).toBeEnabled();
});

it.each([
  "mosaic replacement",
  "extras replacement",
  "photo replacement",
  "unmount",
] as const)(
  "aborts an in-flight PDF on %s and suppresses a late download",
  async (change) => {
    let finish!: (value: Uint8Array) => void;
    createPdf.mockImplementation(
      () =>
        new Promise<Uint8Array>((resolve) => {
          finish = resolve;
        }),
    );
    const createUrl = vi.fn(() => "blob:obsolete-guide");
    Object.defineProperty(URL, "createObjectURL", {
      value: createUrl,
      configurable: true,
    });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    const { rerender, unmount } = render(
      <BuildGuideDownload mosaic={source} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Build guide PDF" }));
    fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
    await waitFor(() => expect(createPdf).toHaveBeenCalledOnce());
    const signal: AbortSignal = createPdf.mock.calls[0][2].signal;
    expect(signal.aborted).toBe(false);

    if (change === "mosaic replacement") {
      // A newly generated revision replaces the object while export still owns the old snapshot.
      const replacement = { ...source, render_revision: "2" };
      rerender(<BuildGuideDownload mosaic={replacement} />);
    } else if (change === "extras replacement") {
      rerender(<BuildGuideDownload mosaic={source} extras={[]} />);
    } else if (change === "photo replacement") {
      rerender(<BuildGuideDownload mosaic={source} photo={photo} />);
    } else {
      unmount();
    }
    expect(signal.aborted).toBe(true);
    // The renderer may finish despite cancellation; the component must still discard its result.
    await act(async () => finish(new Uint8Array([37, 80, 68, 70])));
    expect(createUrl).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
  },
);

it("keeps the colored stud map through marker changes, reopening, and every PDF progress update", async () => {
  const fills: [string, number, number, number, number][] = [];
  const context = {
    fillStyle: "",
    fillRect(x: number, y: number, w: number, h: number) {
      fills.push([this.fillStyle, x, y, w, h]);
    },
  };
  vi.mocked(HTMLCanvasElement.prototype.getContext, {
    partial: true,
  }).mockReturnValue(context);
  const tile = {
    id: "one",
    p: "tile",
    c: 1,
    x: 0,
    y: 1,
    width: 3,
    height: 2,
    rotation: 0,
    z: 0,
    height_ldu: 8,
    top_connection: "flat",
  } as const;
  const mosaic: MosaicResponse = {
    ...source,
    placements: [tile, { ...tile, id: "two", c: 2, x: 4 }],
    catalog_entries: [
      {
        part_id: "tile",
        color_id: 1,
        rgb: "112233",
      } as MosaicResponse["catalog_entries"][number],
    ],
  };
  createPdf.mockReturnValue(new Promise(() => {}));
  const { rerender } = render(<BuildGuideDownload mosaic={mosaic} />);
  const toggle = screen.getByRole("button", { name: "Build guide PDF" });
  fireEvent.click(toggle);
  const initialFills = [
    ["#FFFFFF", 0, 0, 32, 48],
    ["#112233", 0, 1, 3, 2],
    ["#A1A1AA", 4, 1, 3, 2],
  ];
  expect(fills).toEqual(initialFills);
  fireEvent.change(screen.getByLabelText("Column"), { target: { value: "4" } });
  fireEvent.click(toggle);
  fireEvent.click(toggle);
  fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
  await waitFor(() => expect(createPdf).toHaveBeenCalledOnce());
  const { onProgress } = createPdf.mock.calls[0][2];
  for (let step = 1; step <= 277; step++) {
    act(() => onProgress(step, 277));
  }
  expect(screen.getByRole("status")).toHaveTextContent(
    "Preparing step 277 of 277",
  );
  expect(fills).toEqual(initialFills);
  rerender(
    <BuildGuideDownload
      mosaic={{ ...mosaic, placements: [], baseplate_rgb: "445566" }}
    />,
  );
  expect(fills.slice(initialFills.length)).toEqual([["#445566", 0, 0, 32, 48]]);
});
