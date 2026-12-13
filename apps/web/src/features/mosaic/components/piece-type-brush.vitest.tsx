import { useState } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ImageCropRect } from "../lib/image-crop";
import { emptyPieceTypeMask, type PieceTypeMask } from "../lib/piece-type-mask";
import { PieceTypeBrush } from "./piece-type-brush";
const changed = vi.fn();
const ended = vi.fn();
const crop = { x: 0.25, y: 0, width: 0.5, height: 1 };
let resize: ResizeObserverCallback;
function resizeStage(width: number, height: number) {
  act(() => {
    resize(
      [{ contentRect: { width, height } } as ResizeObserverEntry],
      {} as ResizeObserver,
    );
  });
}
function Harness({
  initialMask = emptyPieceTypeMask(8, 4),
  selectedCrop = crop,
}: {
  initialMask?: PieceTypeMask;
  selectedCrop?: ImageCropRect;
}) {
  const [mask, setMask] = useState(initialMask);
  return (
    <PieceTypeBrush
      src="blob:photo"
      crop={selectedCrop}
      mask={mask}
      onChange={(next) => {
        changed(next);
        setMask(next);
      }}
      onInteractionStart={() => {}}
      onInteractionEnd={ended}
    />
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: ResizeObserverCallback) {
        resize = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "PointerEvent",
    class extends MouseEvent {
      pointerId: number;
      pointerType: string;
      isPrimary: boolean;
      constructor(type: string, options: PointerEventInit = {}) {
        super(type, options);
        this.pointerId = options.pointerId ?? 1;
        this.pointerType = options.pointerType ?? "mouse";
        this.isPrimary = options.isPrimary ?? true;
      }
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it("navigates one accessible stud, paints and erases, and reverses edits including clear", () => {
  render(<Harness />);
  const cell = screen.getByRole("gridcell");
  fireEvent.keyDown(cell, { key: "ArrowRight" });
  fireEvent.keyDown(cell, { key: "ArrowDown" });
  fireEvent.click(screen.getByRole("button", { name: "Brick" }));
  fireEvent.keyDown(cell, { key: " " });
  expect(cell).toHaveAccessibleName("Row 2, column 2: Brick");
  expect(changed.mock.lastCall![0].cells).toBe(
    "00000000030000000000000000000000",
  );
  fireEvent.click(screen.getByRole("button", { name: "Clear brush" }));
  expect(cell).toHaveAccessibleName("Row 2, column 2: Any");
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(cell).toHaveAccessibleName("Row 2, column 2: Brick");
  fireEvent.click(screen.getByRole("button", { name: "Redo" }));
  expect(cell).toHaveAccessibleName("Row 2, column 2: Any");
  fireEvent.keyDown(cell, { key: " " });
  fireEvent.keyDown(cell, { key: "Delete" });
  expect(cell).toHaveAccessibleName("Row 2, column 2: Any");
  expect(screen.getAllByRole("gridcell")).toHaveLength(1);
  expect(screen.getByRole("img")).toHaveStyle({
    left: "-50%",
    width: "200%",
    height: "100%",
  });
});
it.each(["mouse", "touch"])(
  "paints a continuous %s stroke out to clamped edges and undoes the whole stroke",
  (pointerType) => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Tile" }));
    const board = screen.getByRole("grid");
    vi.spyOn(board, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 80,
      height: 40,
    } as DOMRect);
    const captured = new Set<number>();
    board.setPointerCapture = vi.fn((id) => {
      captured.add(id);
    });
    board.hasPointerCapture = (id) => captured.has(id);
    board.releasePointerCapture = vi.fn((id) => {
      captured.delete(id);
    });
    fireEvent.pointerDown(board, {
      button: 0,
      pointerId: 7,
      clientX: 5,
      clientY: 5,
      pointerType,
    });
    expect(board.setPointerCapture).toHaveBeenCalledExactlyOnceWith(7);
    expect(board.hasPointerCapture(7)).toBe(true);
    fireEvent.pointerMove(board, {
      pointerId: 7,
      clientX: 100,
      clientY: 5,
      pointerType,
    });
    expect(changed).not.toHaveBeenCalled();
    expect(ended).not.toHaveBeenCalled();
    fireEvent.pointerUp(board, {
      pointerId: 7,
      clientX: 100,
      clientY: 5,
      pointerType,
    });
    expect(board.releasePointerCapture).toHaveBeenCalledExactlyOnceWith(7);
    expect(board.hasPointerCapture(7)).toBe(false);
    expect(changed).toHaveBeenCalledOnce();
    expect(changed.mock.lastCall![0].cells).toBe(
      "11111111000000000000000000000000",
    );
    expect(ended).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(changed.mock.lastCall![0].cells).toBe("0".repeat(32));
  },
);

it("starts with Any and an untouched photo, and erasing removes only the semantic overlay", () => {
  const context = {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    fillStyle: "",
  };
  vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(
    function (this: HTMLCanvasElement) {
      return this.classList.contains("piece-brush-wash")
        ? (context as unknown as CanvasRenderingContext2D)
        : null;
    },
  );
  render(<Harness />);
  resizeStage(400, 200);
  const photo = screen.getByRole("img");
  const any = screen.getByRole("button", { name: "Any / Erase" });
  const cell = screen.getByRole("gridcell");
  expect(any).toHaveAttribute("aria-pressed", "true");
  expect(cell).toHaveAccessibleName("Row 1, column 1: Any");
  expect(context.fillRect).not.toHaveBeenCalled();
  fireEvent.keyDown(cell, { key: " " });
  expect(changed).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Plate" }));
  fireEvent.keyDown(cell, { key: " " });
  expect(context.fillRect).toHaveBeenLastCalledWith(0, 0, 1, 1);
  expect(context.fillStyle).toBe("#d97706");
  context.fillRect.mockClear();
  fireEvent.click(any);
  fireEvent.keyDown(cell, { key: " " });
  expect(changed.mock.lastCall![0].cells).toBe("0".repeat(32));
  const overlay = screen.getByRole("grid").querySelector("canvas")!;
  expect(context.clearRect).toHaveBeenLastCalledWith(
    0,
    0,
    overlay.width,
    overlay.height,
  );
  expect(context.fillRect).not.toHaveBeenCalled();
  expect(screen.getByRole("img")).toBe(photo);
  expect(photo).toHaveAttribute("src", "blob:photo");
});

it("keeps a coalesced turn when a pen stroke is interrupted and ignores the later pointer-up", () => {
  render(<Harness initialMask={emptyPieceTypeMask(3, 3)} />);
  const board = screen.getByRole("grid");
  vi.spyOn(board, "getBoundingClientRect").mockReturnValue({
    left: 0,
    top: 0,
    width: 30,
    height: 30,
  } as DOMRect);
  board.setPointerCapture = vi.fn();
  fireEvent.click(screen.getByRole("button", { name: "Plate" }));
  fireEvent.pointerDown(board, { clientX: 5, clientY: 5, pointerType: "pen" });
  const move = new PointerEvent("pointermove", {
    bubbles: true,
    clientX: 25,
    clientY: 25,
    pointerType: "pen",
  });
  Object.defineProperty(move, "getCoalescedEvents", {
    value: () => [{ clientX: 25, clientY: 5 }],
  });
  fireEvent(board, move);
  fireEvent.pointerCancel(board);
  fireEvent.pointerUp(board, { clientX: 5, clientY: 25 });
  expect(changed).toHaveBeenCalledOnce();
  expect(changed.mock.lastCall![0].cells).toBe("222002002");
  expect(ended).toHaveBeenCalledOnce();
});

it.each([
  [32, 32, 360, 360],
  [32, 96, 120, 360],
  [144, 48, 640, 640 / 3],
  [144, 144, 360, 360],
  [1, 144, 2.5, 360],
  [144, 1, 640, 640 / 144],
])(
  "fits the whole %s × %s stud crop into both stage dimensions",
  (width, height, expectedWidth, expectedHeight) => {
    render(<Harness initialMask={emptyPieceTypeMask(width, height)} />);
    resizeStage(640, 360);
    const board = screen.getByRole("grid");
    expect(parseFloat(board.style.width)).toBeCloseTo(expectedWidth);
    expect(parseFloat(board.style.height)).toBeCloseTo(expectedHeight);
    expect(parseFloat(board.style.width)).toBeLessThanOrEqual(640);
    expect(parseFloat(board.style.height)).toBeLessThanOrEqual(360);
  },
);

it("shows exactly the normalized source crop and retains painted constraints when the crop changes", () => {
  const { rerender } = render(<Harness />);
  resizeStage(640, 360);
  fireEvent.click(screen.getByRole("button", { name: "Brick" }));
  fireEvent.keyDown(screen.getByRole("gridcell"), { key: " " });
  rerender(
    <Harness selectedCrop={{ x: 0.125, y: 0.25, width: 0.5, height: 0.25 }} />,
  );
  const photo = screen.getByRole("img");
  expect(photo).toHaveStyle({
    left: "-25%",
    top: "-100%",
    width: "200%",
    height: "400%",
  });
  // The clipped source occupies x=1/8..5/8 and y=1/4..1/2.
  const sourceWidth = parseFloat(photo.style.width);
  const sourceHeight = parseFloat(photo.style.height);
  expect(-parseFloat(photo.style.left) / sourceWidth).toBe(1 / 8);
  expect((100 - parseFloat(photo.style.left)) / sourceWidth).toBe(5 / 8);
  expect(-parseFloat(photo.style.top) / sourceHeight).toBe(1 / 4);
  expect((100 - parseFloat(photo.style.top)) / sourceHeight).toBe(1 / 2);
  expect(screen.getByRole("gridcell")).toHaveAccessibleName(
    "Row 1, column 1: Brick",
  );
  expect(changed).toHaveBeenCalledTimes(1);
});

it("keeps pointer studs aligned with the crop after stage resize and a DPR change", () => {
  const context = {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
  };
  vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(
    function (this: HTMLCanvasElement) {
      return this.classList.contains("piece-brush-wash")
        ? (context as unknown as CanvasRenderingContext2D)
        : null;
    },
  );
  render(<Harness />);
  const board = screen.getByRole("grid");
  const canvas = board.querySelector("canvas")!;
  const stage = board.parentElement!;
  let stageBounds = { left: 20, top: 30, width: 600, height: 400 };
  vi.spyOn(stage, "getBoundingClientRect").mockImplementation(
    () => stageBounds as DOMRect,
  );
  vi.spyOn(board, "getBoundingClientRect").mockImplementation(() => {
    const width = parseFloat(board.style.width);
    const height = parseFloat(board.style.height);
    return {
      left: stageBounds.left + (stageBounds.width - width) / 2,
      top: stageBounds.top + (stageBounds.height - height) / 2,
      width,
      height,
    } as DOMRect;
  });
  board.setPointerCapture = vi.fn();
  resizeStage(600, 400);
  fireEvent.click(screen.getByRole("button", { name: "Tile" }));
  fireEvent.pointerDown(board, { clientX: 21, clientY: 81 });
  fireEvent.pointerUp(board, { clientX: 21, clientY: 81 });
  expect(changed.mock.lastCall![0].cells).toBe(`1${"0".repeat(31)}`);

  stageBounds = { left: 20, top: 30, width: 160, height: 120 };
  resizeStage(160, 120);
  vi.stubGlobal("devicePixelRatio", 2);
  fireEvent(window, new Event("resize"));
  expect(board).toHaveStyle({ width: "160px", height: "80px" });
  expect(canvas.width / canvas.height).toBe(2);
  fireEvent.pointerDown(board, { clientX: 179, clientY: 129 });
  fireEvent.pointerUp(board, { clientX: 179, clientY: 129 });
  expect(changed.mock.lastCall![0].cells).toBe(`1${"0".repeat(30)}1`);
  expect(context.fillRect).toHaveBeenLastCalledWith(7, 3, 1, 1);
  expect(screen.getByRole("gridcell")).toHaveAccessibleName(
    "Row 4, column 8: Tile",
  );
});

it("previews a round brush before painting and uses the selected diameter for the stroke", () => {
  render(<Harness initialMask={emptyPieceTypeMask(5, 5)} />);
  resizeStage(100, 100);
  const board = screen.getByRole("grid");
  vi.spyOn(board, "getBoundingClientRect").mockReturnValue({
    left: 0,
    top: 0,
    width: 100,
    height: 100,
  } as DOMRect);
  board.setPointerCapture = vi.fn();
  fireEvent.click(screen.getByRole("button", { name: "Brick" }));
  fireEvent.change(screen.getByRole("slider", { name: "Brush size" }), {
    target: { value: "3" },
  });
  vi.useFakeTimers();
  const point = { clientX: 50, clientY: 50 };
  fireEvent.pointerMove(board, point);
  vi.advanceTimersToNextFrame();
  vi.useRealTimers();
  expect(changed).not.toHaveBeenCalled();
  expect(board.querySelector("svg")).toHaveStyle({
    left: "50%",
    top: "50%",
    width: "60%",
    height: "60%",
    visibility: "visible",
  });
  fireEvent.pointerDown(board, point);
  fireEvent.pointerUp(board, point);
  expect(changed.mock.lastCall![0].cells).toBe(
    ["00000", "00300", "03330", "00300", "00000"].join(""),
  );
});

it("enlarges a dense mask for inspection and keeps the same painted stud when returning to the photo", () => {
  render(<Harness initialMask={emptyPieceTypeMask(144, 144)} />);
  resizeStage(288, 288);
  const board = screen.getByRole("grid");
  const cell = screen.getByRole("gridcell");
  const view = screen.getByRole("button", { name: "Mask only" });
  fireEvent.click(view);
  expect(view).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByRole("img")).toBeNull();
  expect(parseFloat(board.style.width) / 144).toBeGreaterThanOrEqual(16);
  fireEvent.click(screen.getByRole("button", { name: "Brick" }));
  fireEvent.keyDown(cell, { key: "End" });
  fireEvent.keyDown(cell, { key: " " });
  fireEvent.click(view);
  expect(board).toHaveStyle({ width: "288px" });
  expect(screen.getByRole("img")).toBeVisible();
  expect(cell).toHaveAccessibleName("Row 1, column 144: Brick");
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(cell).toHaveAccessibleName("Row 1, column 144: Any");
});

it("tracks the scrolled board while previewing and releasing a reversed touch rectangle", () => {
  render(<Harness />);
  resizeStage(80, 40);
  fireEvent.click(screen.getByRole("button", { name: "Rectangle" }));
  fireEvent.click(screen.getByRole("button", { name: "Plate" }));
  const board = screen.getByRole("grid");
  const bounds = vi
    .spyOn(board, "getBoundingClientRect")
    .mockReturnValue(new DOMRect(0, 0, 80, 40));
  board.setPointerCapture = vi.fn();
  fireEvent.pointerDown(board, {
    clientX: 45,
    clientY: 25,
    pointerType: "touch",
  });
  vi.useFakeTimers();
  bounds.mockReturnValue(new DOMRect(-20, 0, 80, 40));
  fireEvent.pointerMove(board, {
    clientX: 5,
    clientY: 15,
    pointerType: "touch",
  });
  vi.advanceTimersToNextFrame();
  vi.useRealTimers();
  expect(board.querySelector(".piece-brush-rectangle")).toHaveStyle({
    left: "25%",
    top: "25%",
    width: "37.5%",
    height: "50%",
  });
  expect(changed).not.toHaveBeenCalled();
  bounds.mockReturnValue(new DOMRect(-20, -10, 80, 40));
  fireEvent.pointerUp(board, {
    clientX: -30,
    clientY: 5,
    pointerType: "touch",
  });
  const expected = ["00000000", "22222000", "22222000", "00000000"].join("");
  expect(changed).toHaveBeenCalledExactlyOnceWith({
    width: 8,
    height: 4,
    cells: expected,
  });
  expect(ended).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(changed.mock.lastCall![0].cells).toBe("0".repeat(32));
  fireEvent.click(screen.getByRole("button", { name: "Redo" }));
  expect(changed.mock.lastCall![0].cells).toBe(expected);
  ended.mockClear();
  fireEvent.pointerDown(board, { clientX: 5, clientY: 5 });
  fireEvent.pointerMove(board, { clientX: 75, clientY: 35 });
  fireEvent.pointerCancel(board);
  fireEvent.pointerUp(board, { clientX: 75, clientY: 35 });
  expect(ended).toHaveBeenCalledOnce();
  expect(changed).toHaveBeenCalledTimes(3);
  expect(board.querySelector(".piece-brush-rectangle")).not.toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(changed.mock.lastCall![0].cells).toBe("0".repeat(32));
});

it("clears only the keyboard-selected rectangle in mask view and discards an escaped selection", () => {
  render(<Harness initialMask={{ width: 3, height: 3, cells: "333333333" }} />);
  fireEvent.click(screen.getByRole("button", { name: "Mask only" }));
  fireEvent.click(screen.getByRole("button", { name: "Rectangle" }));
  const cell = screen.getByRole("gridcell");
  fireEvent.keyDown(cell, { key: " " });
  fireEvent.keyDown(cell, { key: "ArrowRight" });
  fireEvent.keyDown(cell, { key: "Escape" });
  expect(changed).not.toHaveBeenCalled();
  fireEvent.keyDown(cell, { key: "Enter" });
  fireEvent.keyDown(cell, { key: "ArrowRight" });
  fireEvent.keyDown(cell, { key: "ArrowDown" });
  const announcement = document.querySelector('[aria-live="polite"]');
  expect(announcement).toHaveTextContent("Rectangle, 2 × 2 studs.");
  fireEvent.keyDown(cell, { key: "Enter" });
  expect(announcement).not.toHaveTextContent("Rectangle");
  expect(changed).toHaveBeenCalledExactlyOnceWith({
    width: 3,
    height: 3,
    cells: "300300333",
  });
});
