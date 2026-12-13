import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { photo } from "@api/domains/generation/generation-test-fixtures";
import { createdMosaic, postPng, serveMosaics } from "./http.test-support";
import { buildApp } from "@api/app/build-app";
import { workspace } from "@api/domains/ingest/fixture.test-support";
import { buildCatalog } from "@api/domains/ingest/ingest";
import { createMosaicServices } from "@api/mosaic-services";
import { createMosaicRepository } from "@api/domains/mosaics/memory-repository";
import { createMosaicRoutes } from "@api/domains/mosaics/routes";

test("restore returns a conflict when the catalog changes between reading placements and swatches", async () => {
  await using fixture = await workspace();
  await buildCatalog({
    ...fixture.options,
    ldrawDir: fixture.library,
    partsCsv: await fixture.write("parts", "part_num,name,part_cat_id\n3069b,Tile 1 x 2,9\n"),
    elementsCsv: await fixture.write("elements", "element_id,part_num,color_id\ntile,3069b,0\n"),
  });
  const services = createMosaicServices(fixture.options.outputDb);
  const app = buildApp({ version: "test", log: () => {} }).route(
    "/v1/mosaics",
    createMosaicRoutes(
      {
        ...services,
        getPalette(id) {
          using db = new Database(fixture.options.outputDb);
          db.transaction(() => {
            db.run("UPDATE colors SET rgb='010203' WHERE color_id=0");
            db.run("UPDATE catalog_meta SET revision='replacement' WHERE id=1");
          })();
          return services.getPalette(id);
        },
      },
      createMosaicRepository(),
      "",
    ),
  );
  await using original = serveMosaics(fixture.options.outputDb, "");
  const image = await photo(1, 1, ["000000"]).png().toBuffer();
  const board = await createdMosaic(
    await original.request("/v1/mosaics?width=32&height=32&allowed=3069b:0", postPng(image)),
  );
  const response = await app.request("/v1/mosaics/restore", {
    method: "POST",
    body: JSON.stringify({
      width: 32,
      height: 32,
      baseplate_size: 32,
      placements: board.placements,
    }),
  });
  expect(response.status).toBe(409);
});
