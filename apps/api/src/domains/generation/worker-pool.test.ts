import { expect, test } from "bun:test";
import { blackPhoto, part } from "./generation-test-fixtures";
import { generateMosaicInWorker } from "./worker-pool";

async function smallUpload() {
  const image = await blackPhoto();
  const palette = [part("square", [1, 1])];
  return async (signal: AbortSignal) =>
    generateMosaicInWorker(image, { width: 1, height: 1, signal }, palette);
}

test("a cancelled waiting upload makes room for the next generation in a full queue", async () => {
  const run = await smallUpload();
  const controller = new AbortController();
  const others = new AbortController().signal;
  const admitted = Array.from({ length: 9 }, async () => run(others));
  const rejected = Promise.allSettled([run(controller.signal), run(others)]);
  controller.abort();

  const mosaics = await Promise.all([...admitted, run(others)]);
  expect(await rejected).toMatchObject([
    { status: "rejected", reason: { name: "AbortError" } },
    { status: "rejected", reason: { status: 503 } },
  ]);
  expect(mosaics.every((mosaic) => mosaic.placements[0]?.p === "square")).toBe(true);
});
