import type { ProjectImages } from "./project-catalog";
import type { ImageCropRect, ImageDimensions } from "./image-crop";
import { isExtraPieceEligible, MAX_EXTRA_QUANTITY } from "./mosaic-types";
import type {
  BrickFamily,
  CollectionKey,
  ExtraPiece,
  FillStrategy,
  MosaicResponse,
  TileCatalogEntry,
} from "./mosaic-types";
import type {
  PieceTypeCode,
  PieceTypeMask,
  StudPoint,
} from "./piece-type-mask";

import {
  check,
  record,
  number,
  list,
  nullable,
  choice,
  string,
  int,
  boolean,
  MAX_SELECTION,
  MAX_SIDE,
  families,
  strategies,
} from "./project-values";
import { entry, catalogByKey } from "./project-catalog";
import { mosaic } from "./project-layout";

export const MAX_GUIDE_TITLE_LENGTH = 4096;

export type MosaicProject = {
  file: File | null;
  dimensions: ImageDimensions | null;
  crop: ImageCropRect | null;
  size: 32 | 48;
  color32: 2 | 15;
  multiple: boolean;
  columns: number;
  rows: number;
  limitCopies: boolean;
  capInput: string;
  maxCopies: number;
  fillStrategy: FillStrategy;
  pieceTypeMask: PieceTypeMask;
  brush: { type: PieceTypeCode; size: number };
  guideStart: StudPoint | null;
  guideTitle: string;
  extras?: ExtraPiece[];
  selection: (TileCatalogEntry & { originScope: CollectionKey })[];
  preferences: Partial<
    Record<BrickFamily, { sizes: string[]; colors: number[] | null }>
  >;
  originNames: Partial<Record<CollectionKey, string>>;
  browsedTheme: CollectionKey;
  mosaic: MosaicResponse | null;
  changed: boolean;
};

function collection(value: unknown): CollectionKey {
  return string(value, 32, /^(basic|printed|theme:\d+)$/) as CollectionKey;
}
export function parseState(
  value: unknown,
  file: File | null,
  images: ProjectImages,
): MosaicProject {
  const s = record(value);
  const size = choice(s.size, [32, 48] as const),
    multiple = boolean(s.multiple);
  const columns = int(s.columns, 1, 3),
    rows = int(s.rows, 1, 3);
  const width = size * (multiple ? columns : 1),
    height = size * (multiple ? rows : 1);
  const mask = record(s.pieceTypeMask);
  const cells = string(mask.cells, width * height, /^[0123]+$/);
  check(
    mask.width === width &&
      mask.height === height &&
      cells.length === width * height,
  );
  const dimensions = nullable(s.dimensions, (v) => {
    const d = record(v);
    const w = int(d.width, 1, 16_000_000),
      h = int(d.height, 1, 16_000_000);
    check(file && w * h <= 16_000_000);
    return { width: w, height: h };
  });
  const crop = nullable(s.crop, (v) => {
    const c = record(v);
    const x = number(c.x, 0, 1),
      y = number(c.y, 0, 1),
      w = number(c.width, Number.MIN_VALUE, 1),
      h = number(c.height, Number.MIN_VALUE, 1);
    check(dimensions && x + w <= 1 + 1e-9 && y + h <= 1 + 1e-9);
    return { x, y, width: w, height: h };
  });
  const preferences: MosaicProject["preferences"] = {};
  for (const [key, v] of Object.entries(record(s.preferences))) {
    const p = record(v);
    preferences[choice(key, families)] = {
      sizes: list(p.sizes, 144, (v) => string(v, 5, /^[1-9]\d?x[1-9]\d?$/)),
      colors: nullable(p.colors, (v) => list(v, 2048, int)),
    };
  }
  const originNames: MosaicProject["originNames"] = {};
  for (const [key, v] of Object.entries(record(s.originNames)))
    originNames[collection(key)] = string(v);
  const selection = list(s.selection, MAX_SELECTION, (v) => ({
    ...entry(v, images),
    originScope: collection(record(v).originScope),
  }));
  catalogByKey(selection);
  const extras = list(
    s.extras === undefined ? [] : s.extras,
    MAX_SELECTION,
    (v) => {
      const extra = record(v);
      const piece = entry(extra.entry, images);
      check(isExtraPieceEligible(piece), "Invalid extra piece in project.");
      return {
        entry: piece,
        quantity: int(extra.quantity, 1, MAX_EXTRA_QUANTITY),
      };
    },
  );
  catalogByKey(extras.map((extra) => extra.entry));
  const brush = record(s.brush);
  const result = nullable(s.mosaic, (v) => mosaic(v, images));
  if (result && s.changed === false)
    check(
      result.width === width &&
        result.height === height &&
        (result.baseplate_size ?? result.width) === size &&
        (result.baseplate_color_id === null ||
          result.baseplate_color_id === (size === 48 ? 71 : s.color32)) &&
        result.fill_strategy === s.fillStrategy,
      "Invalid current mosaic for the saved project settings.",
    );
  const guideStart = nullable(s.guideStart, (v) => {
    check(result);
    const p = record(v);
    return {
      x: int(p.x, 0, result.width - 1),
      y: int(p.y, 0, result.height - 1),
    };
  });
  return {
    file,
    dimensions,
    crop,
    size,
    multiple,
    columns,
    rows,
    color32: choice(s.color32, [2, 15] as const),
    pieceTypeMask: { width, height, cells },
    limitCopies: boolean(s.limitCopies),
    capInput: string(s.capInput, 128),
    maxCopies: int(s.maxCopies, 1, MAX_SIDE ** 2),
    fillStrategy: choice(s.fillStrategy, strategies),
    selection,
    extras,
    preferences,
    originNames,
    browsedTheme: collection(s.browsedTheme),
    mosaic: result,
    changed: boolean(s.changed),
    brush: {
      type: choice(brush.type, ["0", "1", "2", "3"] as const),
      size: choice(brush.size, [1, 3, 5, 7, 9, 11, 13, 15]),
    },
    guideStart,
    guideTitle:
      s.guideTitle === undefined
        ? ""
        : string(s.guideTitle, MAX_GUIDE_TITLE_LENGTH),
  };
}
