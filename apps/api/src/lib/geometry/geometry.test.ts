import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { classifyGeometry, discoverKeywordMappings } from "./classify";
import { LDrawGeometry } from "./ldraw";
import { brickFamily } from "./families";

const fixtures = path.resolve(import.meta.dir, "../../../tests/fixtures/ldraw");
const temporary: string[] = [];
async function library(files: Record<string, string>) {
  const root = await mkdtemp(path.join(tmpdir(), "lego-geometry-"));
  temporary.push(root);
  await mkdir(path.join(root, "parts"));
  for (const [name, data] of Object.entries(files)) {
    await writeFile(path.join(root, "parts", name), data);
  }
  return root;
}
afterEach(async () => {
  for (const dir of temporary.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});
test("nested mirrored, sheared and rotated subparts resolve their transformed endpoints", async () => {
  const root = await library({
    "root.dat": "1 16 10 0 0 0 0 1 0 2 0 -1 0 0 child.dat",
    "child.dat": "1 16 1 2 3 -1 1 0 0 1 0 0 0 1 tri.dat",
    "tri.dat": "3 16 0 0 0 2 0 0 0 2 0\n5 24 0 0 0 2 0 0 999 999 999 -999 -999 -999",
  });
  expect(await new LDrawGeometry(root).bounds("root.dat")).toEqual([
    [13, 4, -3],
    [13, 8, 1],
  ]);
});
test("official 1×1 brick retains stud height, nominal height and authorship", async () => {
  const geometry = new LDrawGeometry(fixtures);
  expect(await classifyGeometry("3005", geometry, {})).toMatchObject({
    geometry_bbox_ldu: [20, 28, 20],
    dimensions_studs: [1, 1],
    height_ldu: 24,
    placement_compatibility: "supported",
  });
  expect(geometry.sources["parts/3005.dat"]).toMatchObject({
    author: expect.stringContaining("James Jessiman"),
    license: expect.stringContaining("CC BY 4.0"),
    sha256: expect.stringMatching(/^[a-f0-9]{64}$/u),
  });
});
test.each([
  [80, "verified"],
  [80.000001, "verified"],
  [80.000002, "exceeds-envelope"],
  [100, "exceeds-envelope"],
] as const)(
  "unreviewed 80 by %s LDU footprint is %s and ineligible for placement",
  async (span, status) => {
    const root = await library({ "model.dat": `2 24 0 0 0 80 1000 ${span}` });
    expect(
      await classifyGeometry("part", new LDrawGeometry(root), { part: "model.dat" }),
    ).toMatchObject({
      geometry_bbox_ldu: [80, 1000, span],
      geometry_status: status,
      placement_compatibility: "unsupported",
    });
  },
);
test("missing, cyclic and unmapped geometry remains unresolved", async () => {
  const link = "1 16 0 0 0 1 0 0 0 1 0 0 0 1 ";
  const geometry = new LDrawGeometry(
    await library({
      "model.dat": `2 24 0 0 0 20 8 20\n${link}missing.dat`,
      "cycle.dat": `${link}cycle.dat`,
    }),
  );
  expect(await classifyGeometry("model", geometry, { model: "model.dat" })).toMatchObject({
    geometry_status: "review",
    geometry_reason: expect.stringContaining("Missing"),
  });
  let failure: unknown;
  try {
    await geometry.bounds("cycle.dat");
  } catch (error) {
    failure = error;
  }
  expect(failure).toMatchObject({ message: expect.stringContaining("Cyclic") });
  expect(await classifyGeometry("model", geometry, {})).toMatchObject({
    geometry_status: "unknown",
  });
});
test("only unique explicit header keywords map Rebrickable part IDs", async () => {
  const root = await library({
    "a.dat": "0 Title\n\n0 !KEYWORDS Rebrickable abc, Rebrickable sheet, Rebrickable wrong words",
    "b.dat": "0 !KEYWORDS Rebrickable sheet",
  });
  const [mapping, ambiguous] = await discoverKeywordMappings(root);
  expect(mapping).toEqual({ abc: "a.dat" });
  expect([...ambiguous]).toEqual(["sheet"]);
});

const longParts = [
  ["2445", 2, 12, 8],
  ["2456", 2, 6, 24],
  ["3006", 2, 10, 24],
  ["3007", 2, 8, 24],
  ["3008", 1, 8, 24],
  ["3009", 1, 6, 24],
  ["3034", 2, 8, 8],
  ["3460", 1, 8, 8],
  ["3666", 1, 6, 8],
  ["3795", 2, 6, 8],
  ["3832", 2, 10, 8],
  ["4162", 1, 8, 8],
  ["4477", 1, 10, 8],
  ["60479", 1, 12, 8],
  ["6111", 1, 10, 24],
  ["6112", 1, 12, 24],
  ["6636", 1, 6, 8],
  ["69729", 2, 6, 8],
  ["78329", 1, 5, 8],
] as const;
test.each(longParts)(
  "reviewed long part %s matches its official model only",
  async (...[part, width, depth, height]) => {
    const geometry = new LDrawGeometry(fixtures);
    expect(await classifyGeometry(part, geometry, {})).toMatchObject({
      placement_compatibility: "supported",
      dimensions_studs: [width, depth],
      height_ldu: height,
    });
    expect(
      await classifyGeometry("unreviewed", geometry, { unreviewed: `${part}.dat` }),
    ).toMatchObject({ geometry_status: "exceeds-envelope" });
  },
);
test("official round, corner, offset and sloping bodies retain their measured profiles", async () => {
  const geometry = new LDrawGeometry(fixtures);
  const [round, hole, corner, slope] = await Promise.all(
    ["98138", "15535", "2420", "3039"].map(async (part) => classifyGeometry(part, geometry, {})),
  );
  expect(round?.shape_profile?.outline).toHaveLength(32);
  expect(hole?.shape_profile?.holes).toHaveLength(1);
  expect(corner?.shape_profile?.outline).toEqual([
    [0, 0],
    [2, 0],
    [2, 1],
    [1, 1],
    [1, 2],
    [0, 2],
  ]);
  expect(slope?.shape_profile?.studs).toEqual([
    [0.5, 1.5],
    [1.5, 1.5],
  ]);
  expect(await classifyGeometry("11477", geometry, {})).toMatchObject({
    height_ldu: 16,
    shape_profile: { surface: "curved", low_height_ldu: 4, slope_axis: "y" },
  });
});
test.each([
  ["generic", 11, "bricks"],
  ["generic", 20, "round-bricks"],
  ["generic", 5, "modified-bricks"],
  ["generic", 6, "modified-bricks"],
  ["generic", 14, "plates"],
  ["generic", 21, "round-plates"],
  ["generic", 9, "modified-plates"],
  ["generic", 49, "modified-plates"],
  ["generic", 19, "tiles"],
  ["generic", 67, "round-tiles"],
  ["generic", 15, "modified-tiles"],
  ["generic", 3, "slopes"],
  ["generic", 37, "curved-slopes"],
  ["2357", 11, "modified-bricks"],
  ["702", 11, "modified-bricks"],
  ["15397", 14, "modified-plates"],
  ["2420", 14, "modified-plates"],
  ["2639", 14, "modified-plates"],
  ["73831", 14, "modified-plates"],
  ["77844", 14, "modified-plates"],
  ["14719", 19, "modified-tiles"],
  ["generic", null, null],
  ["generic", 999, null],
] as const)("part %s in category %s belongs to %s", (part, category, expected) => {
  expect(brickFamily(part, category)).toBe(expected);
});
