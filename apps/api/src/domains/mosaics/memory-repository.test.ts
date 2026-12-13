import { expect, test } from "bun:test";
import { mosaicSelectionRequestSchema } from "@lego-art/shared";
import { uploadQuery } from "./query";
import { uploadSelection } from "./selection";
import { demoMosaic } from "./demo";
import { createMosaicRepository } from "./memory-repository";

test("selection tokens retain their catalog revision and expire after thirty minutes", () => {
  let now = 12_345;
  const repository = createMosaicRepository(() => now);
  const selection = mosaicSelectionRequestSchema.parse({ allowed: ["3070b:0"] });
  const id = repository.saveSelection(selection, "revision-1");
  now += 30 * 60 * 1000 - 1;
  expect(repository.getSelection(id)).toMatchObject({ selection, revision: "revision-1" });
  now += 1;
  expect(() => repository.getSelection(id)).toThrow("Selection expired");
});

test("selections and mosaics retain only the latest 32 independent records", () => {
  const repository = createMosaicRepository();
  const selection = mosaicSelectionRequestSchema.parse({ allowed: ["3070b:0"] });
  const demo = demoMosaic("");
  const ids = Array.from({ length: 33 }, (_unused, index) => {
    repository.saveMosaic({ ...demo, id: String(index) });
    return repository.saveSelection(selection, "revision");
  });
  expect(() => repository.getMosaic("0")).toThrow("Mosaic not found");
  expect(repository.getMosaic("1").id).toBe("1");
  expect(() => repository.getSelection(String(ids[0]))).toThrow("Selection expired");
  expect(repository.getSelection(String(ids[1])).selection).toEqual(selection);
});

test("uploading with a token from an older catalog revision requires a new selection", () => {
  const repository = createMosaicRepository();
  const selection = mosaicSelectionRequestSchema.parse({ allowed: ["3070b:0"] });
  const token = repository.saveSelection(selection, "before");
  const query = uploadQuery(
    new URLSearchParams({ width: "32", height: "32", selection_id: token }),
  );
  expect(() => uploadSelection(query, "after", repository)).toThrow(
    "Catalog changed. Create a new selection",
  );
});
