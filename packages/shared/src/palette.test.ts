import { expect, test } from "bun:test";
import { effectivePaletteRgb } from "./palette";

test.each([
  ["LDraw wins the RGB comparison", { id: 2, imported: "237841", expected: "00852B" }],
  ["Rebrickable wins the RGB comparison", { id: 1, imported: "0055BF", expected: "0055BF" }],
  ["the RGB comparison ties", { id: 308, imported: "352100", expected: "352100" }],
  ["Aqua has no matched chart swatch", { id: 118, imported: "B3D7D1", expected: "B3D7D1" }],
  ["the imported Green swatch changes", { id: 2, imported: "198441", expected: "198441" }],
  [
    "a part scan supplies the Coral exception",
    { id: 1050, imported: "ff698f", expected: "FF6D77" },
  ],
] as const)("when %s, resolves %j", (_case, { id, imported, expected }) => {
  expect(effectivePaletteRgb(id, imported)).toBe(expected);
});
