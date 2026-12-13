import { PALETTE_REVISION } from "@lego-art/shared";
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { createCatalogRoutes } from "@api/domains/catalog/routes";
import { listCatalogParts } from "@api/domains/catalog/parts";
import { listCatalogDesigns } from "@api/domains/catalog/designs";
import { listCatalogThemes } from "@api/domains/catalog/themes";
import { type Fixture, workspace } from "@api/domains/ingest/fixture.test-support";
import { buildCatalog } from "@api/domains/ingest/ingest";

const searchKey = "q";

test("unpaired brick designs are paginated and searchable without a fabricated selectable color", async () => {
  await using fx = await workspace();
  await unpairedFixture(fx);
  const filter = { [searchKey]: "brick", unpaired: true, limit: 1 };
  const page = listCatalogDesigns(filter, fx.options.outputDb);
  expect(page).toMatchObject({
    revision: `test-rev:${PALETTE_REVISION}`,
    total_designs: 4,
    total: 2,
    entries: [
      {
        part_id: "3001",
        part_name: "Brick 2 x 4",
        category_name: "Bricks",
        color_status: "unknown",
        observed_color_count: 0,
        selectable: false,
      },
    ],
  });
  checkUnpairedFields(page.entries[0]);
  expect(
    listCatalogDesigns({ ...filter, offset: 1 }, fx.options.outputDb).entries.map(
      (entry) => entry.part_id,
    ),
  ).toEqual(["3002"]);
  expect(listCatalogParts({ [searchKey]: "3001" }, fx.options.outputDb).entries).toEqual([]);
  expect(
    listCatalogDesigns({ [searchKey]: "3070b" }, fx.options.outputDb).entries[0],
  ).toMatchObject({
    observed_color_count: 2,
    color_status: "observed",
  });
});
test("size facets count every valid rotated footprint across pages and retain tall parts", async () => {
  await using fx = await workspace();
  await sizeFixture(fx);
  const filter = {
    collections: ["basic"] as ["basic"],
    brick_family: "bricks" as const,
    limit: 200,
  };
  checkSizePages(fx, filter);
  checkSizeNavigation(fx, filter);
  const response = await createCatalogRoutes(fx.options.outputDb).request(
    "/parts?footprint_size=2x1",
  );
  expect(response.status).toBe(422);
});
interface SizeFilter {
  collections: ["basic"];
  brick_family: "bricks";
  limit: number;
}
function checkSizePages(fx: Fixture, filter: SizeFilter) {
  const first = listCatalogParts(filter, fx.options.outputDb);
  expect(first.entries).toHaveLength(200);
  expect(first.sizes).toEqual([
    { key: "1x2", ready_count: 205 },
    { key: "1x4", ready_count: 1 },
    { key: "2x2", ready_count: 1 },
    { key: "2x3", ready_count: 1 },
  ]);
  const page = listCatalogParts(
    { ...filter, footprint_size: "1x2", offset: 200 },
    fx.options.outputDb,
  );
  expect(page.total).toBe(205);
  expect(page.entries).toHaveLength(5);
  expect(
    page.entries.every((entry) => entry.dimensions_studs?.toSorted().join("x") === "1x2"),
  ).toBe(true);
  expect(page.sizes).toEqual(first.sizes);
  expect(page.families.find((family) => family.key === "plates")?.ready_count).toBe(1);
}
function checkSizeNavigation(fx: Fixture, filter: SizeFilter) {
  const first = listCatalogParts(filter, fx.options.outputDb);
  const tall = listCatalogParts({ ...filter, [searchKey]: "tall" }, fx.options.outputDb);
  expect(tall.sizes).toEqual([{ key: "2x3", ready_count: 1 }]);
  expect(tall.entries[0]?.height_ldu).toBe(240);
  const all = listCatalogParts({ collections: ["basic"], limit: 1 }, fx.options.outputDb);
  expect(all.sizes[0]).toEqual({ key: "1x1", ready_count: 1 });
  expect(listCatalogThemes(fx.options.outputDb).basic_families).toEqual(all.families);
  expect(listCatalogParts({ ...filter, include_facets: false }, fx.options.outputDb)).toEqual({
    ...first,
    sizes: [],
    families: [],
  });
}

async function unpairedFixture(fx: Fixture) {
  const partsCsv = await fx.write(
    "parts",
    `${await Bun.file(fx.options.partsCsv).text()}3002,Brick without color,0,1,Plastic\n`,
  );
  await buildCatalog({ ...fx.options, partsCsv });
  using db = new Database(fx.options.outputDb);
  db.query("INSERT INTO pairs(part_id,color_id) VALUES('3001',999999)").run();
}

function checkUnpairedFields(entry: unknown) {
  expect(entry).toHaveProperty("geometry_status");
  expect(entry).not.toHaveProperty("rgb");
  expect(entry).not.toHaveProperty("color_id");
}

async function sizeFixture(fx: Fixture) {
  const ids = ["rotated", "normal", "wide", "square", "tall", "plate", "review"];
  const shapes = [
    [2, 1],
    [1, 2],
    [1, 4],
    [2, 2],
    [2, 3],
    [1, 1],
    [1, 3],
  ];
  const colors = Array.from({ length: 205 }, (unused, id) => id);
  await buildCatalog({
    ...fx.options,
    partsCsv: await fx.write(
      "parts",
      `part_num,name,part_cat_id\n${ids
        .map((id) => [id, id, id === "plate" ? 14 : 11].join(","))
        .join("\n")}`,
    ),
    colorsCsv: await fx.write(
      "colors",
      `id,name,rgb,is_trans\n${colors
        .map((id) => [id, `Color ${id}`, id === 204 ? "invalid" : "C91A09", "f"].join(","))
        .join("\n")}`,
    ),
    elementsCsv: await fx.write(
      "elements",
      `element_id,part_num,color_id\n${[
        ...colors.map((id) => [`e${id}`, "rotated", id].join(",")),
        ...ids.slice(1).map((id) => [id, id, 0].join(",")),
      ].join("\n")}`,
    ),
  });
  using db = new Database(fx.options.outputDb);
  for (const [index, id] of ids.entries()) {
    const compatibility = id === "review" ? "review" : "supported";
    db.query("UPDATE parts SET geometry=?,compatibility=? WHERE part_id=?").run(
      JSON.stringify({
        dimensions_studs: shapes[index],
        brick_family: id === "plate" ? "plates" : "bricks",
        placement_compatibility: compatibility,
        height_ldu: id === "tall" ? 240 : 8,
      }),
      compatibility,
      id,
    );
  }
}
