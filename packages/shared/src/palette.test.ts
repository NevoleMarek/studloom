import { expect, test } from "bun:test";
import { createPalette, effectivePaletteRgb } from "./palette";

test.each([
  ["LDraw wins the RGB comparison", { id: 2, imported: "237841", expected: "00852B" }],
  ["Rebrickable wins the RGB comparison", { id: 1, imported: "0055BF", expected: "0055BF" }],
  ["the RGB comparison ties", { id: 308, imported: "352100", expected: "352100" }],
  ["Aqua has no matched chart swatch", { id: 118, imported: "B3D7D1", expected: "B3D7D1" }],
  [
    "an unknown color keeps its imported casing",
    { id: 99_999, imported: "ab12cd", expected: "ab12cd" },
  ],
  ["the imported Green swatch changes", { id: 2, imported: "198441", expected: "198441" }],
  [
    "a part scan supplies the Coral exception",
    { id: 1050, imported: "ff698f", expected: "FF6D77" },
  ],
] as const)("when %s, resolves %j", (_case, { id, imported, expected }) => {
  expect(effectivePaletteRgb(id, imported)).toBe(expected);
});

test("catalog caches invalidate when a reviewed swatch or its matching input changes", () => {
  const green = { importedRgb: "237841", effectiveRgb: "00852B", rule: "chart" };
  const reviewed = createPalette({ 2: green }).revision;
  expect(createPalette({ 2: { ...green, importedRgb: "257541" } }).revision).not.toBe(reviewed);
  expect(createPalette({ 2: { ...green, effectiveRgb: "00852C" } }).revision).not.toBe(reviewed);
  expect(createPalette({ 3: green }).revision).not.toBe(reviewed);
  const updatedCitation = { ...green, rule: "updated citation" };
  expect(createPalette({ 2: updatedCitation }).revision).toBe(reviewed);
});
