import { expect, test } from "bun:test";
import { type MosaicPlacement, brickLinkMappingsSchema } from "@lego-art/shared";
import { buildBrickLinkExport, omissionsCsv, wantedListXml } from "./service";
import data from "./data/bricklink-mappings.json";

function physical(parts: readonly (readonly [string, number])[]) {
  const placements: MosaicPlacement[] = parts.map(([part, color], index) => ({
    id: String(index),
    p: part,
    c: color,
    x: index * 2,
    y: 0,
    z: 0,
    width: 2,
    height: 4,
    rotation: index % 2 === 0 ? 0 : 90,
    height_ldu: 8,
    top_connection: "flat",
  }));
  return { id: "stored", placements };
}

const mappings = {
  version: "review",
  sources: [],
  parts: { "alias-a": ["3070"], "alias-b": ["3070"], print: ["printed"] },
  colors: { "0": [11], "99": [11], "4": [5] },
};

test("rotated multi-stud pieces and requested extras merge by marketplace identity while prints and colors stay distinct", () => {
  const mosaic = physical([
    ["alias-a", 0],
    ["alias-a", 0],
    ["alias-b", 99],
    ["print", 4],
    ["alias-a", 4],
    ["print", 0],
  ]);
  const extras = [
    { part_id: "alias-b", color_id: 99, quantity: 3 },
    { part_id: "unknown", color_id: 4, quantity: 5 },
  ];
  const result = buildBrickLinkExport(mosaic, extras, mappings);
  expect(result).toMatchObject({
    total_pieces: 14,
    mapped_pieces: 9,
    total_rows: 6,
    mapped_rows: 5,
    items: [
      { part_id: "3070", color_id: 5, quantity: 1 },
      { part_id: "3070", color_id: 11, quantity: 6 },
      { part_id: "printed", color_id: 5, quantity: 1 },
      { part_id: "printed", color_id: 11, quantity: 1 },
    ],
    omissions: [
      { part_id: "unknown", color_id: 4, quantity: 5, reasons: ["Missing BrickLink part mapping"] },
    ],
  });
  expect(buildBrickLinkExport(mosaic, [], mappings).total_pieces).toBe(6);
});

test("ambiguous and missing identities report each reason and CSV quotes catalog part fields", () => {
  const mosaic = physical([
    ["alias-a", 0],
    ["alias-a", 4],
    ["alias-a", 123],
    ["ambiguous", 0],
    ['missing,"print"', 123],
  ]);
  const result = buildBrickLinkExport(mosaic, [], {
    ...mappings,
    parts: { ...mappings.parts, ambiguous: ["3068", "3068b"] },
    colors: { "0": [11, 11], "4": [5, 59] },
  });
  expect(result.items).toEqual([{ part_id: "3070", color_id: 11, quantity: 1 }]);
  expect(omissionsCsv(result)).toBe(
    [
      "Catalog part,Catalog color,Physical quantity,Reason",
      "alias-a,4,1,Ambiguous BrickLink color mapping",
      "alias-a,123,1,Missing BrickLink color mapping",
      "ambiguous,0,1,Ambiguous BrickLink part mapping",
      '"missing,""print""",123,1,Missing BrickLink part mapping; Missing BrickLink color mapping',
      "",
    ].join("\r\n"),
  );
});

test("wanted-list XML escapes text and includes only BrickLink purchasing fields", () => {
  const report = buildBrickLinkExport(physical([]), [], mappings);
  report.items.push({ part_id: 'part&<"', color_id: 11, quantity: 2 });
  expect(wantedListXml(report)).toBe(
    '<INVENTORY><ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>part&amp;&lt;"</ITEMID><COLOR>11</COLOR><MINQTY>2</MINQTY></ITEM></INVENTORY>',
  );
});

test.each([
  ["parts", ""],
  ["parts", " bad"],
  ["colors", -1],
  ["colors", "11"],
])("rejects invalid %s mapping candidate %p", (field, candidate) => {
  expect(
    brickLinkMappingsSchema.safeParse({ ...mappings, [field]: { source: [candidate] } }).success,
  ).toBe(false);
});

test("the released crosswalk records exact print, solid, color and source evidence", () => {
  expect(data.parts).toMatchObject({
    "2431pr0080": ["2431pb0429"],
    "3069b": ["3069"],
    "3070b": ["3070"],
  });
  expect(data.colors).toMatchObject({ "0": [11], "19": [2], "15": [1] });
  expect(data.parts).not.toHaveProperty("2431pr9999");
  expect(data.colors).not.toHaveProperty("1143");
  expect(data.provenance.parts["2431pr0080"]).toMatchObject({
    author: "Jens Brühl [jb70]",
    license: "CC BY 4.0",
    path: "parts/2431pt9.dat",
  });
});

const identities: Record<string, string> = {
  "3062a": "3062a",
  "3941": "3941",
  "6141": "4073",
  "4032a": "4032",
  "60474": "60474",
  "98138": "98138",
  "4150": "4150",
  "14769": "14769",
  "67095": "67095",
  "15535": "15535",
  "2357": "2357",
  "2420": "2420",
  "14719": "14719",
  "26601": "26601",
  "2450": "2450",
  "30503": "30503",
  "35787": "35787",
  "3794a": "3794a",
  "3794b": "3794b",
  "15573": "15573",
  "87580": "87580",
  "34103": "34103",
  "33909": "33909",
  "3040a": "3040old",
  "3040b": "3040",
  "3039": "3039",
  "3038": "3038",
  "3037": "3037",
  "4286": "4286",
  "3298": "3298",
  "3297": "3297",
  "54200": "54200",
  "11477": "11477",
  "15068": "15068",
  "50950": "50950",
  "61678": "61678",
  "88930": "88930",
  "3070bpr0007": "3070p07",
};
test("reviewed basic families retain their exact molds and unknown mold 3794u is omitted", () => {
  const rows: [string, number][] = Object.keys(identities).map((part) => [part, 0]);
  const report = buildBrickLinkExport(physical([...rows, ["3794u", 0]]));
  expect(report).toMatchObject({
    mapped_pieces: 38,
    total_pieces: 39,
    omissions: [
      { part_id: "3794u", color_id: 0, quantity: 1, reasons: ["Missing BrickLink part mapping"] },
    ],
  });
  expect(report.items).toEqual(
    Object.values(identities)
      .toSorted()
      .map((part) => ({ part_id: part, color_id: 11, quantity: 1 })),
  );
});

test("six reviewed prints use canonical numbers and the unreviewed shortened print is omitted", () => {
  const rows: [string, number][] = [
    "2431pr0075",
    "2431pr0081",
    "2431pr0104",
    "2431pr9998",
    "2431pr0133",
    "2431pr0142",
    "2431pr0142",
    "2431pr0032",
  ].map((part) => [part, 0]);
  const report = buildBrickLinkExport(physical(rows));
  expect(report).toMatchObject({
    total_pieces: 8,
    mapped_pieces: 7,
    total_rows: 7,
    mapped_rows: 6,
    omissions: [
      {
        part_id: "2431pr0032",
        color_id: 0,
        quantity: 1,
        reasons: ["Missing BrickLink part mapping"],
      },
    ],
  });
  expect(report.items.map((item) => [item.part_id, item.quantity])).toEqual([
    ["2431pb0366", 1],
    ["2431pb0415", 1],
    ["2431pb0490", 1],
    ["2431pb0502", 1],
    ["2431pb0537", 1],
    ["2431pb0593", 2],
  ]);
});

test("mapped items and omissions retain lexical export order for numbered variants", () => {
  const mosaic = physical([
    ["print2", 0],
    ["print10", 0],
    ["extra2", 0],
    ["extra10", 0],
  ]);
  const report = buildBrickLinkExport(mosaic, [], {
    ...mappings,
    parts: { print2: ["mapped2"], print10: ["mapped10"] },
  });
  expect(report.items.map((row) => row.part_id)).toEqual(["mapped10", "mapped2"]);
  expect(report.omissions.map((row) => row.part_id)).toEqual(["extra10", "extra2"]);
});
