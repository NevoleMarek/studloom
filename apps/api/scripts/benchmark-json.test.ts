import { expect, test } from "bun:test";
import { benchmarkJson } from "./benchmark-json";

test("frozen-palette bytes preserve Python's Unicode escapes and physical float precision", () => {
  const palette = [
    {
      part_name: "白🧱",
      geometry_bbox_ldu: [20, 0.000001, -0],
      dimensions_studs: [1, 2],
    },
  ];
  expect(benchmarkJson(palette)).toBe(
    String.raw`[{"dimensions_studs": [1, 2], "geometry_bbox_ldu": [20.0, 1e-06, -0.0], "part_name": "\u767d\ud83e\uddf1"}]`,
  );
});
