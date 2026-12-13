import { expect, test } from "bun:test";
import { hasFullSeamFootprint } from "./seam-coverage";

test("solid rectangular shapes bridge a joint while cutaways and holes inside the same envelope do not", () => {
  const dimensions_studs: [number, number] = [2, 2];
  const outline: [number, number][] = [
    [2, 0],
    [0, 0],
    [0, 2],
    [2, 2],
  ];
  expect(hasFullSeamFootprint({ dimensions_studs, shape_profile: { outline, holes: [] } })).toBe(
    true,
  );
  expect(
    hasFullSeamFootprint({
      dimensions_studs,
      shape_profile: { outline: outline.slice(1), holes: [] },
    }),
  ).toBe(false);
  expect(
    hasFullSeamFootprint({
      dimensions_studs,
      shape_profile: {
        outline,
        holes: [
          [
            [0.5, 0.5],
            [1, 0.5],
            [1, 1],
          ],
        ],
      },
    }),
  ).toBe(false);
});
