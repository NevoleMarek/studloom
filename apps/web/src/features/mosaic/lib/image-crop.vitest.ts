import { describe, expect, it } from "vitest";
import { centeredCrop, adaptCrop, moveCrop, resizeCrop } from "./image-crop";

describe("square source crop", () => {
  it.each([
    [
      { width: 400, height: 200 },
      { x: 0.25, y: 0, width: 0.5, height: 1 },
    ],
    [
      { width: 200, height: 400 },
      { x: 0, y: 0.25, width: 1, height: 0.5 },
    ],
    [
      { width: 200, height: 200 },
      { x: 0, y: 0, width: 1, height: 1 },
    ],
  ])("centers the largest square in a %o source", (image, expected) => {
    expect(centeredCrop(image)).toEqual(expected);
  });

  it("moves in source pixels and clamps both edges without changing square dimensions", () => {
    const image = { width: 400, height: 200 };
    const crop = { x: 0.25, y: 0.25, width: 0.25, height: 0.5 };
    expect(moveCrop(crop, image, 20, -10)).toEqual({
      x: 0.3,
      y: 0.2,
      width: 0.25,
      height: 0.5,
    });
    expect(moveCrop(crop, image, -1000, 1000)).toEqual({
      x: 0,
      y: 0.5,
      width: 0.25,
      height: 0.5,
    });
    expect(moveCrop(crop, image, 1000, -1000)).toEqual({
      x: 0.75,
      y: 0,
      width: 0.25,
      height: 0.5,
    });
  });

  it("resizes from an anchored opposite corner and cannot cross the image boundary", () => {
    const crop = { x: 0.25, y: 0.25, width: 0.25, height: 0.5 };
    const image = { width: 400, height: 200 };
    expect(resizeCrop(crop, image, "top-left", -20, -10)).toEqual({
      x: 0.2,
      y: 0.15,
      width: 0.3,
      height: 0.6,
    });
    expect(resizeCrop(crop, image, "bottom-right", 1000, 1000)).toEqual({
      x: 0.25,
      y: 0.25,
      width: 0.375,
      height: 0.75,
    });
  });

  it("keeps a minimum square of one tenth of the source's shorter edge", () => {
    expect(
      resizeCrop(
        { x: 0.25, y: 0.25, width: 0.25, height: 0.5 },
        { width: 400, height: 200 },
        "bottom-left",
        1000,
        -1000,
      ),
    ).toEqual({ x: 0.45, y: 0.25, width: 0.05, height: 0.1 });
  });
});

describe("rectangular source crop", () => {
  it.each([
    [
      { width: 400, height: 200 },
      3,
      { x: 0, y: 1 / 6, width: 1, height: 2 / 3 },
    ],
    [{ width: 200, height: 400 }, 0.5, { x: 0, y: 0, width: 1, height: 1 }],
    [
      { width: 200, height: 400 },
      2,
      { x: 0, y: 0.375, width: 1, height: 0.25 },
    ],
  ])("inscribes a fresh %o source at aspect %s", (image, aspect, expected) => {
    const crop = centeredCrop(image, aspect);
    for (const key of ["x", "y", "width", "height"] as const)
      expect(crop[key]).toBeCloseTo(expected[key]);
  });

  it("keeps a narrow crop adapted at the source edge in bounds when resizing below its usual minimum", () => {
    const image = { width: 400, height: 200 };
    const crop = adaptCrop(
      { x: 0, y: 0.45, width: 0.05, height: 0.1 },
      image,
      3,
    );
    const resized = resizeCrop(crop, image, "top-left", 1000, 1000);
    expect(resized.x).toBeGreaterThanOrEqual(0);
    expect(resized.y).toBeGreaterThanOrEqual(0);
    expect(resized.x + resized.width).toBeLessThanOrEqual(1);
    expect(resized.y + resized.height).toBeLessThanOrEqual(1);
    expect(
      (resized.width * image.width) / (resized.height * image.height),
    ).toBeCloseTo(3);
  });

  it.each([1 / 3, 3])(
    "keeps the selected center and fits an aspect %s inside the source",
    (aspect) => {
      const image = { width: 400, height: 200 };
      const crop = adaptCrop(
        { x: 0.5, y: 0.25, width: 0.5, height: 0.5 },
        image,
        aspect,
      );
      expect(crop.x + crop.width / 2).toBeCloseTo(0.75);
      expect(crop.y + crop.height / 2).toBeCloseTo(0.5);
      expect(
        (crop.width * image.width) / (crop.height * image.height),
      ).toBeCloseTo(aspect);
      expect(crop.x).toBeGreaterThanOrEqual(0);
      expect(crop.y).toBeGreaterThanOrEqual(0);
      expect(crop.x + crop.width).toBeLessThanOrEqual(1);
      expect(crop.y + crop.height).toBeLessThanOrEqual(1);
    },
  );
});
