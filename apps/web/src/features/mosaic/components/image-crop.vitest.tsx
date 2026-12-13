import { useState } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  centeredCrop,
  type ImageCropRect,
  type ImageDimensions,
} from "../lib/image-crop";
import { ImageCrop } from "./image-crop";

const changed = vi.fn();
const started = vi.fn();
const dirty = vi.fn();
const ended = vi.fn();
const loaded = vi.fn();
const initial = { x: 0.25, y: 0.25, width: 0.25, height: 0.5 };

function Harness({
  image = { width: 400, height: 200 },
  initialCrop = initial,
}: {
  image?: ImageDimensions;
  initialCrop?: ImageCropRect;
}) {
  const [crop, setCrop] = useState<ImageCropRect>(initialCrop);
  return (
    <ImageCrop
      src="blob:source"
      dimensions={image}
      crop={crop}
      onLoad={loaded}
      onChange={(next) => {
        changed(next);
        setCrop(next);
      }}
      onCropDirty={dirty}
      onInteractionStart={started}
      onInteractionEnd={ended}
    />
  );
}

function open(dimensions?: ImageDimensions, initialCrop?: ImageCropRect) {
  render(<Harness image={dimensions} initialCrop={initialCrop} />);
  const image = screen.getByRole("img", { name: "Source image" });
  vi.spyOn(image.parentElement!, "getBoundingClientRect").mockReturnValue({
    width: 200,
    height: 100,
    left: 0,
    top: 0,
    right: 200,
    bottom: 100,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  for (const button of screen.getAllByRole("button")) {
    const captured = new Set<number>();
    button.setPointerCapture = vi.fn((id) => captured.add(id));
    button.hasPointerCapture = (id) => captured.has(id);
    button.releasePointerCapture = vi.fn((id) => captured.delete(id));
  }
  return screen.getByRole("button", { name: "Move crop" });
}

beforeEach(() => {
  vi.clearAllMocks();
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
  vi.useRealTimers();
});

it("reports the browser's oriented intrinsic dimensions without inventing a crop before load", async () => {
  render(
    <ImageCrop
      src="blob:source"
      dimensions={null}
      crop={null}
      onLoad={loaded}
      onChange={changed}
      onCropDirty={dirty}
      onInteractionStart={started}
      onInteractionEnd={ended}
    />,
  );
  expect(
    screen.queryByRole("button", { name: "Move crop" }),
  ).not.toBeInTheDocument();
  const image = screen.getByRole("img");
  Object.defineProperties(image, {
    naturalWidth: { value: 200 },
    naturalHeight: { value: 400 },
  });
  await act(async () => {
    fireEvent.load(image);
  });
  expect(loaded).toHaveBeenCalledExactlyOnceWith({ width: 200, height: 400 });
  expect(changed).not.toHaveBeenCalled();
});

it.each(["mouse", "touch"])(
  "previews a %s drag and commits its final release coordinates once",
  (pointerType) => {
    vi.useFakeTimers();
    const move = open();
    fireEvent.pointerDown(move, {
      pointerId: 7,
      pointerType,
      clientX: 50,
      clientY: 25,
      button: 0,
    });
    expect(started).toHaveBeenCalledOnce();
    expect(move).toHaveFocus();
    fireEvent.pointerMove(move, {
      pointerId: 8,
      pointerType,
      clientX: 150,
      clientY: 75,
    });
    expect(changed).not.toHaveBeenCalled();
    fireEvent.pointerMove(move, {
      pointerId: 7,
      pointerType,
      clientX: 60,
      clientY: 20,
    });
    expect(dirty).toHaveBeenCalledOnce();
    expect(changed).not.toHaveBeenCalled();
    vi.advanceTimersToNextFrame();
    expect(move.parentElement).toHaveStyle({
      left: "30%",
      top: "20%",
      width: "25%",
      height: "50%",
    });
    expect(ended).not.toHaveBeenCalled();
    fireEvent.pointerUp(move, { pointerId: 8, clientX: 120, clientY: 15 });
    expect(ended).not.toHaveBeenCalled();
    fireEvent.pointerUp(move, {
      pointerId: 7,
      pointerType,
      clientX: 70,
      clientY: 15,
    });
    expect(changed).toHaveBeenCalledExactlyOnceWith({
      x: 0.35,
      y: 0.15,
      width: 0.25,
      height: 0.5,
    });
    expect(dirty).toHaveBeenCalledOnce();
    fireEvent.lostPointerCapture(move, { pointerId: 7 });
    expect(ended).toHaveBeenCalledOnce();
    expect(move.releasePointerCapture).toHaveBeenCalledWith(7);
  },
);

it("resizes a touch corner as a square and clamps it to the source boundary", () => {
  open();
  const corner = screen.getByRole("button", {
    name: "Resize crop bottom right",
  });
  fireEvent.pointerDown(corner, {
    pointerId: 1,
    pointerType: "touch",
    clientX: 100,
    clientY: 75,
    button: 0,
  });
  fireEvent.pointerUp(corner, {
    pointerId: 1,
    pointerType: "touch",
    clientX: 500,
    clientY: 500,
  });
  expect(changed).toHaveBeenLastCalledWith({
    x: 0.25,
    y: 0.25,
    width: 0.375,
    height: 0.75,
  });
  expect(ended).toHaveBeenCalledOnce();
});

it.each(["cancel", "lost capture", "blur", "resize", "unmount"])(
  "finishes a moved gesture on %s and ignores subsequent pointer movement",
  (ending) => {
    const move = open();
    fireEvent.pointerDown(move, {
      pointerId: 1,
      clientX: 50,
      clientY: 25,
      button: 0,
    });
    fireEvent.pointerMove(move, { pointerId: 1, clientX: 60, clientY: 25 });
    if (ending === "cancel") fireEvent.pointerCancel(move, { pointerId: 1 });
    if (ending === "lost capture")
      fireEvent.lostPointerCapture(move, { pointerId: 1 });
    if (ending === "blur") fireEvent.blur(window);
    if (ending === "resize") fireEvent.resize(window);
    if (ending === "unmount") cleanup();
    expect(ended).toHaveBeenCalledOnce();
    fireEvent.pointerMove(move, { pointerId: 1, clientX: 80, clientY: 25 });
    expect(changed).toHaveBeenCalledExactlyOnceWith({ ...initial, x: 0.3 });
  },
);

it("moves and resizes with arrow keys, supports larger Shift steps, and leaves unrelated keys alone", () => {
  const move = open();
  fireEvent.keyDown(move, { key: "ArrowRight", shiftKey: true });
  expect(changed).toHaveBeenLastCalledWith({
    x: 0.275,
    y: 0.25,
    width: 0.25,
    height: 0.5,
  });
  fireEvent.keyDown(
    screen.getByRole("button", { name: "Resize crop top left" }),
    { key: "ArrowUp" },
  );
  expect(changed).toHaveBeenLastCalledWith({
    x: 0.2725,
    y: 0.245,
    width: 0.2525,
    height: 0.505,
  });
  expect(ended).toHaveBeenCalledTimes(2);
  fireEvent.keyDown(move, { key: "Enter" });
  expect(changed).toHaveBeenCalledTimes(2);
  expect(started).not.toHaveBeenCalled();
});

it.each([
  [{ width: 400, height: 200 }, 2],
  [{ width: 200, height: 400 }, 0.5],
])(
  "keeps a %o source at aspect %s during pointer and keyboard corner resizing",
  (image, aspect) => {
    open(image, centeredCrop(image, aspect));
    const corner = screen.getByRole("button", {
      name: "Resize crop bottom right",
    });
    fireEvent.pointerDown(corner, {
      pointerId: 1,
      button: 0,
      clientX: 180,
      clientY: 90,
    });
    fireEvent.pointerMove(corner, { pointerId: 1, clientX: 140, clientY: 60 });
    fireEvent.pointerUp(corner, { pointerId: 1, clientX: 140, clientY: 60 });
    const pointerCrop = changed.mock.lastCall![0] as ImageCropRect;
    expect(
      (pointerCrop.width * image.width) / (pointerCrop.height * image.height),
    ).toBeCloseTo(aspect);
    expect(pointerCrop.width).toBeLessThan(1);
    fireEvent.keyDown(corner, { key: "ArrowDown", shiftKey: true });
    const keyboardCrop = changed.mock.lastCall![0] as ImageCropRect;
    expect(
      (keyboardCrop.width * image.width) / (keyboardCrop.height * image.height),
    ).toBeCloseTo(aspect);
    expect(keyboardCrop.height).toBeGreaterThan(pointerCrop.height);
    expect(keyboardCrop.x + keyboardCrop.width).toBeLessThanOrEqual(1);
    expect(keyboardCrop.y + keyboardCrop.height).toBeLessThanOrEqual(1);
  },
);
