import { expect, test } from "bun:test";
import { brickLinkMappingsSchema } from "./bricklink";

test.each([
  ["parts", ""],
  ["parts", " bad"],
  ["colors", -1],
  ["colors", "11"],
] as const)(
  "rejects invalid %s candidate %j when loading BrickLink mappings",
  (field, candidate) => {
    expect(
      brickLinkMappingsSchema.safeParse({
        version: "invalid",
        sources: [],
        parts: {},
        colors: {},
        [field]: { source: [candidate] },
      }).success,
    ).toBe(false);
  },
);
