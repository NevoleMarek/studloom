import { afterEach, expect, test } from "bun:test";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { LDrawArtwork } from "./artwork";
import { sha256 } from "./ldraw";

const fixtures = path.resolve(import.meta.dir, "../../../tests/fixtures/ldraw");
const roots: string[] = [];
const license = "0 !LICENSE Licensed under CC BY 4.0 : see CAreadme.txt\n";
async function makeLibrary(copy = false) {
  const root = await mkdtemp(path.join(tmpdir(), "lego-artwork-"));
  roots.push(root);
  await (copy ? cp(fixtures, root, { recursive: true }) : mkdir(path.join(root, "parts")));
  await writeFile(
    path.join(root, "LDConfig.ldr"),
    "0 !COLOUR Black CODE 0 VALUE #000000 EDGE #333333\n0 !COLOUR Trans_Red CODE 40 VALUE #FF0000 EDGE #333333 ALPHA 128",
  );
  return root;
}
async function renderWhite(root: string, model: string) {
  const renderer = new LDrawArtwork(root);
  await renderer.load(model, await renderer.bounds("3069b.dat"));
  return renderer.render("FFFFFF");
}
async function pngPixels(bytes: Buffer) {
  const { data, info } = await sharp(bytes).raw().toBuffer({ resolveWithObject: true });
  return (col: number, row: number) => {
    const index = (row * info.width + col) * 3;
    return data.subarray(index, index + 3).toString("hex");
  };
}
afterEach(async () => {
  for (const root of roots.splice(0)) {
    await rm(root, { recursive: true, force: true });
  }
});
test.each([
  ["3069bph.dat", 96, 32, 24, 0],
  ["3069bpi.dat", 32, 96, 0, 24],
] as const)(
  "official recursive corner print %s preserves PNG orientation, samples and attribution",
  async (...[model, whiteY, blackY, whiteIndex, blackIndex]) => {
    const root = await makeLibrary(true);
    const art = await renderWhite(root, model);
    const bytes = Buffer.from(art.image_url.slice("data:image/png;base64,".length), "base64");
    const pixel = await pngPixels(bytes);
    expect(art).toMatchObject({
      width: 2,
      height: 1,
      sample_width: 8,
      sample_height: 4,
      image_sha256: sha256(bytes),
      orientation: "ldraw-x-right-z-up",
    });
    expect([pixel(32, whiteY), pixel(32, blackY), pixel(224, 64)]).toEqual([
      "ffffff",
      "000000",
      "000000",
    ]);
    expect(art.samples[whiteIndex]).toBe("FFFFFF");
    expect(art.samples[blackIndex]).toMatch(/^(?:[0-3][0-9A-F]){3}$/u);
    const sourceBytes = await readFile(path.join(root, "parts/s/3069bphs01.dat"));
    expect(art.sources).toContainEqual(
      expect.objectContaining({
        path: "parts/s/3069bphs01.dat",
        license: "CC BY 4.0",
        sha256: sha256(sourceBytes),
      }),
    );
  },
);
test.each([
  ["0 !TEXMAP START PLANAR", "Texture-mapped artwork"],
  ["4 0 -10 8 -10 0 8 -10 0 8 0 -10 8 0", "non-top surfaces"],
  ["0 !LICENSE All rights reserved", "Unsupported artwork license"],
  ["4 40 -10 0 -10 0 0 -10 0 0 0 -10 0 0", "translucent artwork color"],
  ["4 0 -10 0 -10 11 0 -10 11 0 0 -10 0 0", "footprint"],
  ["4 16 -10 0 -10 0 0 -10 0 0 0 -10 0 0", "No colored top-face decoration"],
])("unsupported artwork %s is rejected for %s", async (source, reason) => {
  const root = await makeLibrary();
  await writeFile(path.join(root, "parts/model.dat"), license + source);
  const failure = await new LDrawArtwork(root)
    .load("model.dat", [
      [-10, 0, -10],
      [10, 8, 10],
    ])
    .catch((error: unknown) => error);
  expect(failure).toMatchObject({ message: expect.stringContaining(reason) });
});
