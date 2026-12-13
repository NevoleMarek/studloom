import { sampleImage } from "./images";
import { expect, test } from "bun:test";
import sharp from "sharp";
import { generateMosaic } from "./index";
import { failureMessage, part, photo } from "./generation-test-fixtures";

test.each(["png", "jpeg", "webp"] as const)(
  "decodes %s uploads and chooses colors in row-major order",
  async (format) => {
    const bytes = await photo(2, 1, ["000000", "FFFFFF"]).toFormat(format).toBuffer();
    const mosaic = await generateMosaic(bytes, { width: 2, height: 1 }, [
      part("white", [1, 1], { rgb: "FFFFFF" }),
      part("black", [1, 1]),
    ]);
    expect(mosaic.cells.map((cell) => cell.p)).toEqual(["black", "white"]);
  },
);

test.each([
  { damage: "missing IEND", corrupt: (png: Buffer) => png.subarray(0, -12) },
  {
    damage: "invalid text checksum",
    corrupt: (png: Buffer) =>
      Buffer.concat([
        png.subarray(0, -12),
        // One tEXt chunk with a valid keyword and value but a zero checksum.
        Buffer.from("00000003744558746b007600000000", "hex"),
        png.subarray(-12),
      ]),
  },
])("a PNG with $damage is rejected", async ({ corrupt }) => {
  const png = await photo(1, 1, ["FF0000"]).png().toBuffer();
  const pending = sampleImage(corrupt(png), { width: 1, height: 1 }, null);
  expect(await failureMessage(pending)).toBe("Upload a valid JPEG, PNG, or WebP image.");
});

test.each([
  { damage: "a missing checksum", terminal: "0000000049454e44" },
  { damage: "an incorrect checksum", terminal: "0000000049454e4400000000" },
  { damage: "a nonzero length with payload and checksum", terminal: "0000000149454e440000000000" },
])("decodes PNG pixels when the IEND has $damage", async ({ terminal }) => {
  const png = await photo(1, 1, ["FF0000"]).png().toBuffer();
  const bytes = Buffer.concat([png.subarray(0, -12), Buffer.from(terminal, "hex")]);
  const raster = await sampleImage(bytes, { width: 1, height: 1 }, null);
  expect([...raster.data]).toEqual([255, 0, 0]);
});

test("a selected crop follows the EXIF-oriented preview", async () => {
  const bytes = await photo(1, 2, ["000000", "FFFFFF"])
    .withMetadata({ orientation: 6 })
    .png()
    .toBuffer();
  const mosaic = await generateMosaic(
    bytes,
    { width: 1, height: 1, crop: { x: 0, y: 0, width: 0.5, height: 1 } },
    [part("white", [1, 1], { rgb: "FFFFFF" }), part("black", [1, 1])],
  );
  expect(mosaic.cells[0]?.p).toBe("white");
});

test("a non-square crop that cannot be explained by pixel rounding is rejected", async () => {
  const bytes = await photo(
    2,
    2,
    Array.from({ length: 4 }, () => "FFFFFF"),
  )
    .png()
    .toBuffer();
  const pending = generateMosaic(
    bytes,
    { width: 1, height: 1, crop: { x: 0, y: 0, width: 1, height: 0.8 } },
    [part("unit", [1, 1])],
  );
  expect(await failureMessage(pending)).toContain("aspect ratio");
});

test("transparency composites over white before matching on a green baseplate", async () => {
  const bytes = await sharp(Buffer.from([0, 0, 0, 0]), {
    raw: { width: 1, height: 1, channels: 4 },
  })
    .png()
    .toBuffer();
  const mosaic = await generateMosaic(bytes, { width: 1, height: 1, baseplate_color_id: 2 }, [
    part("white", [1, 1], { rgb: "FFFFFF" }),
    part("green", [1, 1], { rgb: "237841" }),
  ]);
  expect(mosaic.cells[0]?.p).toBe("white");
  expect(mosaic.baseplate_rgb).toBe("00852B");
});

test.each([0, 90, 180, 270] as const)(
  "matches the rotated %i-degree print to plate paint by family despite its 24-LDU height",
  async (rotation) => {
    const samples = [
      "FF0000",
      "FF0000",
      "00FF00",
      "00FF00",
      "FF0000",
      "FF0000",
      "00FF00",
      "00FF00",
      "0000FF",
      "0000FF",
      "FFFFFF",
      "FFFFFF",
      "0000FF",
      "0000FF",
      "FFFFFF",
      "FFFFFF",
    ];
    const print = part("z-print", [1, 1], {
      decorated: true,
      brick_family: "plates",
      height_ldu: 24,
      artwork: {
        image_url: "data:image/png;base64,AA==",
        width: 1,
        height: 1,
        sample_width: 4,
        sample_height: 4,
        samples,
        sources: [],
        license: "CC BY 4.0",
        orientation: "ldraw-x-right-z-up",
      },
    });
    const mosaic = await generateMosaic(
      await photo(4, 4, samples).rotate(rotation).png().toBuffer(),
      { width: 1, height: 1, piece_type_mask: { width: 1, height: 1, cells: "2" } },
      [part("solid", [1, 1], { brick_family: "plates", rgb: "808080" }), print],
    );
    expect(mosaic.placements.map((piece) => [piece.p, piece.rotation])).toEqual([
      ["z-print", rotation],
    ]);
  },
);

test("the shape hole exposes the selected physical baseplate and retains a full stud envelope", async () => {
  const ring = part("z-ring", [1, 1], {
    shape_profile: {
      outline: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      holes: [
        [
          [0.25, 0.25],
          [0.75, 0.25],
          [0.75, 0.75],
          [0.25, 0.75],
        ],
      ],
      studs: [],
      surface: "flat",
      slope_axis: null,
      low_height_ldu: null,
    },
  });
  const black = "000000";
  const green = "0A180F";
  const samples = [
    black,
    black,
    black,
    black,
    black,
    green,
    green,
    black,
    black,
    green,
    green,
    black,
    black,
    black,
    black,
    black,
  ];
  const mosaic = await generateMosaic(
    await photo(4, 4, samples).png().toBuffer(),
    { width: 1, height: 1, baseplate_color_id: 2, baseplate_rgb: green },
    [part("a-solid", [1, 1]), ring],
  );
  expect(mosaic.cells).toEqual([{ p: "z-ring", c: 0, placement_id: "0" }]);
});

test.each([
  {
    format: "CMYK JPEG",
    encoded:
      "/9j/7gAOQWRvYmUAZAAAAAAA/9sAQwAIBgYHBgUIBwcHCQkICgwUDQwLCwwZEhMPFB0aHx4dGhwcICQuJyAiLCMcHCg3KSwwMTQ0NB8nOT04MjwuMzQy/8AAFAgAAQABBEMRAE0RAFkRAEsRAP/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/aAA4EQwBNAFkASwAAPwDPrwCvHaxa/9k=",
    expected: [45, 0, 12],
  },
  {
    format: "16-bit grayscale PNG",
    encoded:
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABEAAAAABq7kcWAAAAC0lEQVR4nGNgbAAAAIUAgu4E5b8AAAAASUVORK5CYII=",
    expected: [255, 255, 255],
  },
])("decodes $format into the original RGB working space", async ({ encoded, expected }) => {
  const raster = await sampleImage(Buffer.from(encoded, "base64"), { width: 1, height: 1 }, null);
  expect([...raster.data]).toEqual([...expected]);
});
