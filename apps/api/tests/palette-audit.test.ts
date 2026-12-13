import { beforeAll, expect, test } from "bun:test";
import { effectivePaletteRgb } from "@lego-art/shared";
import { parse } from "csv-parse/sync";

type AuditRow = Record<
  | "Rebrickable color ID"
  | "LDraw color code"
  | "LEGO color ID"
  | "Rebrickable hex"
  | "LDraw hex"
  | "LEGO 2016 hex"
  | "Rebrickable RGB distance"
  | "LDraw RGB distance"
  | "Rebrickable Delta E 76"
  | "LDraw Delta E 76"
  | "Closer by Delta E 76"
  | "Selected source"
  | "Selected hex",
  string
>;

function component(hex: string, start: number) {
  return Number.parseInt(hex.slice(start, start + 2), 16);
}

function rgbDistance(rgb: string, reference: string) {
  return Math.hypot(
    ...[1, 3, 5].map((start) => component(rgb, start) - component(reference, start)),
  );
}

function winner(rebrickable: number, ldraw: number) {
  if (rebrickable === ldraw) {
    return "Tie";
  }
  return rebrickable < ldraw ? "Rebrickable" : "LDraw";
}

function compare(row: AuditRow) {
  const reference = row["LEGO 2016 hex"];
  const rbScore = rgbDistance(row["Rebrickable hex"], reference);
  const ldScore = rgbDistance(row["LDraw hex"], reference);
  return {
    row,
    id: row["Rebrickable color ID"],
    rbScore,
    ldScore,
    rgbWinner: winner(rbScore, ldScore),
    source: ldScore < rbScore ? "LDraw" : "Rebrickable",
    selected: ldScore < rbScore ? row["LDraw hex"] : row["Rebrickable hex"],
    labWinner: winner(Number(row["Rebrickable Delta E 76"]), Number(row["LDraw Delta E 76"])),
  };
}

let rows: AuditRow[];
let matched: ReturnType<typeof compare>[];
beforeAll(async () => {
  const csv = await Bun.file(new URL("../../../spec/palette-audit-v1.csv", import.meta.url)).text();
  rows = parse<AuditRow>(csv, { columns: true });
  matched = rows.filter((row) => row["LEGO 2016 hex"]).map((row) => compare(row));
});

test("mapped chart swatches agree with the recorded distances and selected sources", () => {
  for (const { id, row, rbScore, ldScore, source, selected, labWinner } of matched) {
    expect(row["LEGO color ID"], id).toMatch(/^\d+$/u);
    expect(row["LDraw color code"], id).toMatch(/^\d+$/u);
    expect(Number(row["Rebrickable RGB distance"]), id).toBeCloseTo(rbScore, 4);
    expect(Number(row["LDraw RGB distance"]), id).toBeCloseTo(ldScore, 4);
    expect(row["Closer by Delta E 76"], id).toBe(labWinner);
    expect(row["Selected source"], id).toBe(source);
    expect(row["Selected hex"], id).toBe(selected);
  }
});

function median(scores: number[]) {
  return scores.toSorted((left, right) => left - right)[Math.floor(scores.length / 2)];
}

test("the 2016 audit has 39 chart matches and 12 winners change under ΔE76", () => {
  expect(rows).toHaveLength(124);
  expect(new Set(rows.map((row) => row["Rebrickable color ID"])).size).toBe(124);
  expect(matched).toHaveLength(39);
  expect(matched.filter(({ rgbWinner }) => rgbWinner === "LDraw")).toHaveLength(21);
  expect(matched.filter(({ rgbWinner }) => rgbWinner === "Tie")).toHaveLength(2);
  expect(matched.filter(({ rgbWinner, labWinner }) => rgbWinner !== labWinner)).toHaveLength(12);
  expect(median(matched.map(({ rbScore }) => rbScore))).toBeCloseTo(26.9, 1);
  expect(median(matched.map(({ ldScore }) => ldScore))).toBeCloseTo(22.5, 1);
  expect(median(matched.map(({ rbScore, ldScore }) => Math.min(rbScore, ldScore)))).toBeCloseTo(
    18.2,
    1,
  );
});

function override(row: AuditRow, rule: string) {
  return [
    row["Rebrickable color ID"],
    {
      importedRgb: row["Rebrickable hex"].slice(1),
      effectiveRgb: row["LDraw hex"].slice(1),
      ldrawCode: Number(row["LDraw color code"]),
      rule,
    },
  ];
}

test("the runtime overrides consist of the strictly closer LDraw swatches and the Coral scan", async () => {
  const table = Bun.file(
    new URL("../../../packages/shared/src/palette-overrides.json", import.meta.url),
  );
  const picks = matched
    .filter(({ rgbWinner }) => rgbWinner === "LDraw")
    .map(({ row }) => override(row, "2016-rgb"));
  const coral = rows
    .filter((row) => row["Rebrickable color ID"] === "1050")
    .map((row) => override(row, "coral-scan"));
  expect(coral).toHaveLength(1);
  expect(await table.json()).toEqual(Object.fromEntries([...picks, ...coral]));
});

function expectedSwatch(row: AuditRow) {
  return row["Rebrickable color ID"] === "1050" ? "FF6D77" : row["Selected hex"].slice(1);
}

test("every audited catalog swatch resolves to the selection, with the physical Coral exception", () => {
  for (const row of rows) {
    const id = Number(row["Rebrickable color ID"]);
    const selected = expectedSwatch(row);
    expect(effectivePaletteRgb(id, row["Rebrickable hex"].slice(1)), String(id)).toBe(selected);
  }
});
