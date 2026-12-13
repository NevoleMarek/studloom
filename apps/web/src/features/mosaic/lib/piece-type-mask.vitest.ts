import { expect, it } from "vitest";
import {
  emptyPieceTypeMask,
  paintPieceTypeLine,
  resizePieceTypeMask,
  studAt,
} from "./piece-type-mask";

it("fills every diagonal stud and replaces each cell's previous type", () => {
  const diagonal = paintPieceTypeLine(
    emptyPieceTypeMask(5, 5),
    { x: 0, y: 0 },
    { x: 4, y: 4 },
    "2",
    1,
  );
  expect(diagonal.cells).toBe("2000002000002000002000002");
  const overwritten = paintPieceTypeLine(
    diagonal,
    { x: 2, y: 2 },
    { x: 2, y: 2 },
    "3",
    1,
  );
  expect(overwritten.cells[12]).toBe("3");
  expect(
    paintPieceTypeLine(overwritten, { x: 2, y: 2 }, { x: 2, y: 2 }, "0", 1)
      .cells[12],
  ).toBe("0");
});
it("clips a wide brush at the board edge and clamps outside pointers to edge studs", () => {
  const mask = emptyPieceTypeMask(5, 3);
  expect(
    studAt(-20, 500, { left: 0, top: 0, width: 100, height: 60 }, mask),
  ).toEqual({ x: 0, y: 2 });
  expect(
    paintPieceTypeLine(mask, { x: 0, y: 0 }, { x: 0, y: 0 }, "1", 3).cells,
  ).toBe("110001000000000");
});
it("resamples constraints by normalized nearest neighbor for rectangular layouts", () => {
  expect(
    resizePieceTypeMask({ width: 2, height: 2, cells: "1230" }, 4, 2),
  ).toEqual({ width: 4, height: 2, cells: "11223300" });
  expect(
    resizePieceTypeMask({ width: 4, height: 2, cells: "11223300" }, 2, 1).cells,
  ).toBe("30");
});
