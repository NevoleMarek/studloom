import { expect, it } from "vitest";
import {
  coverDetailBounds,
  placementCamera,
  placementCameras,
} from "./build-guide-camera";
import { GUIDE_COS, GUIDE_SIN } from "./isometric-geometry";

const frame = { width: 250, height: 132 };
const rise = (28 / 20) * GUIDE_SIN;

it("centers the detail on the projected center of the selected stud", () => {
  const view = coverDetailBounds(
    { minX: 0, maxX: 48, minY: -1, maxY: 45 },
    { x: 23, y: 30 },
    { width: 120, height: 80 },
    10,
  );
  expect(view.minX).toBe(17.5);
  expect(view.maxX).toBe(29.5);
  const projectedY = 30.5 * Math.cos(Math.PI / 8);
  expect(view.minY).toBeCloseTo(projectedY - 4);
  expect(view.maxY).toBeCloseTo(projectedY + 4);
});

it.each([
  {
    start: { x: 0, y: 0 },
    artworkWidth: 48,
    minX: 0,
    maxX: 12,
    minY: -1,
    maxY: 7,
  },
  {
    start: { x: 47, y: 47 },
    artworkWidth: 48,
    minX: 36,
    maxX: 48,
    minY: 37,
    maxY: 45,
  },
  {
    start: { x: 7, y: 47 },
    artworkWidth: 8,
    minX: 0,
    maxX: 8,
    minY: 37,
    maxY: 45,
  },
])(
  "keeps the detail inside a $artworkWidth-stud-wide artwork at $start",
  ({ start, artworkWidth, minX, maxX, minY, maxY }) => {
    const view = coverDetailBounds(
      { minX: 0, maxX: artworkWidth, minY: -1, maxY: 45 },
      start,
      { width: 120, height: 80 },
      10,
    );
    expect(view).toEqual({ minX, maxX, minY, maxY });
  },
);

it.each([
  {
    window: { x: 32, y: 32, width: 64, height: 32 },
    work: { x: 62, y: 43, width: 12, height: 2 },
  },
  {
    window: { x: 32, y: 32, width: 32, height: 64 },
    work: { x: 41, y: 61, width: 2, height: 12 },
  },
])(
  "enlarges the whole seam-crossing footprint with headroom and countable context in $window",
  ({ window, work }) => {
    const view = placementCamera(window, work, frame, rise);
    const pitch = Math.min(
      frame.width / view.width,
      frame.height / (view.height * GUIDE_COS + rise),
    );
    const full = Math.min(
      frame.width / window.width,
      frame.height / (window.height * GUIDE_COS + rise),
    );
    expect(pitch).toBeGreaterThan(full * 1.3);
    expect(
      view.x === window.x || view.x + view.width === window.x + window.width,
    ).toBe(true);
    expect(
      view.y === window.y || view.y + view.height === window.y + window.height,
    ).toBe(true);
    expect(view.x).toBeLessThanOrEqual(work.x - 2);
    expect(view.y * GUIDE_COS).toBeLessThanOrEqual(
      (work.y - 2) * GUIDE_COS - rise,
    );
    expect(view.x + view.width).toBeGreaterThanOrEqual(work.x + work.width + 2);
    expect(view.y + view.height).toBeGreaterThanOrEqual(
      work.y + work.height + 2,
    );
  },
);

it("keeps nearby placements in the same view and follows a later step to the board corner", () => {
  const window = { x: 48, y: 0, width: 48, height: 48 };
  const work = { x: 64, y: 15, width: 2, height: 1 };
  const steps = [work, work, { ...work, x: 67 }, { ...work, x: 94, y: 47 }].map(
    (region) => ({ windowId: "A2", region }),
  );
  const [opening, first, nearby, last] = placementCameras(
    steps,
    new Map([["A2", { region: window }]]),
    frame,
    rise,
  );
  expect(opening).toEqual(window);
  expect(nearby).toBe(first);
  expect(first.x).toBeLessThanOrEqual(work.x - 2);
  expect(first.x + first.width).toBeGreaterThanOrEqual(71);
  expect(last.x + last.width).toBe(96);
  expect(last.y + last.height).toBe(48);
  expect(last.width).toBeLessThan(window.width);
});

it.each([
  {
    window: { x: 0, y: 0, width: 32, height: 32 },
    work: { x: 5, y: 5, width: 20, height: 20 },
  },
  {
    window: { x: 0, y: 0, width: 16, height: 16 },
    work: { x: 1, y: 1, width: 1, height: 1 },
  },
])(
  "uses the full footprint when the step is spread out or magnification is marginal",
  ({ window, work }) => {
    expect(placementCamera(window, work, frame, rise)).toBe(window);
  },
);

it("shows the full horizontal and vertical plate pairs on entering or revisiting a window", () => {
  const across = { x: 0, y: 0, width: 64, height: 32 };
  const down = { x: 32, y: 0, width: 32, height: 64 };
  const steps = [
    { windowId: "across", region: { x: 31, y: 8, width: 2, height: 2 } },
    { windowId: "down", region: { x: 40, y: 31, width: 2, height: 2 } },
    { windowId: "across", region: { x: 44, y: 3, width: 1, height: 1 } },
  ];
  expect(
    placementCameras(
      steps,
      new Map([
        ["across", { region: across }],
        ["down", { region: down }],
      ]),
      frame,
      rise,
    ),
  ).toEqual([across, down, across]);
});
