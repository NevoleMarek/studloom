import { expect, test } from "bun:test";
import { tileCatalogEntrySchema } from "./catalog";

test.each([
  {
    holes: [
      [
        [0, 0],
        [1, 1],
      ],
    ],
  },
  {
    outline: [
      [0, 0],
      [2, 0],
      [1, 1],
    ],
  },
  { studs: [[Number.NaN, 0.5]] },
])("rejects corrupt physical profile %j in a one-stud envelope", (change) => {
  expect(
    tileCatalogEntrySchema.safeParse({
      part_id: "bad",
      color_id: 0,
      part_name: "bad",
      color_name: "black",
      dimensions_studs: [1, 1],
      shape_profile: {
        outline: [
          [0, 0],
          [1, 0],
          [0, 1],
        ],
        ...change,
      },
    }).success,
  ).toBe(false);
});
