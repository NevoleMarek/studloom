import type { ProjectImages } from "./project-catalog";
import type { MosaicResponse } from "./mosaic-types";
import { entry, catalogByKey, partId } from "./project-catalog";
import {
  check,
  record,
  number,
  list,
  choice,
  string,
  int,
  RGB,
  MAX_SIDE,
  strategies,
} from "./project-values";

export function mosaic(value: unknown, images: ProjectImages): MosaicResponse {
  const data = record(value);
  const width = int(data.width, 1, MAX_SIDE);
  const height = int(data.height, 1, MAX_SIDE);
  const baseplate_size =
    data.baseplate_size === null
      ? null
      : choice(data.baseplate_size, [32, 48] as const);
  const baseplate_color_id =
    data.baseplate_color_id === null
      ? null
      : choice(data.baseplate_color_id, [2, 15, 71] as const);
  const baseplate_rgb = string(data.baseplate_rgb, 6, RGB);
  const layoutSize = baseplate_size ?? width;
  check(
    (baseplate_size !== null ||
      (width === height && (width === 32 || width === 48))) &&
      width % layoutSize === 0 &&
      height % layoutSize === 0 &&
      Math.max(width, height) <= 3 * layoutSize &&
      (baseplate_color_id === null ||
        (layoutSize === 48) === (baseplate_color_id === 71)),
    "Invalid saved mosaic baseplate layout or color.",
  );
  const area = width * height;
  const catalog_entries = list(data.catalog_entries, area, (v) =>
    entry(v, images),
  );
  const palette = catalogByKey(catalog_entries);
  const cells = list(data.cells, area, (v) => {
    const c = record(v);
    return {
      p: partId(c.p),
      c: int(c.c),
      placement_id: string(c.placement_id, 128),
    };
  });
  check(cells.length === area);
  const covered = new Uint8Array(area);
  const ids = new Set<string>();
  const placements = list(data.placements, area, (v) => {
    const p = record(v);
    const id = string(p.id, 128);
    const part = partId(p.p);
    const color = int(p.c);
    const catalog = palette.get(part + ":" + color);
    check(!ids.has(id) && catalog?.dimensions_studs);
    ids.add(id);
    const x = int(p.x, 0, width - 1),
      y = int(p.y, 0, height - 1);
    const w = int(p.width, 1, Math.min(width - x, 12)),
      h = int(p.height, 1, Math.min(height - y, 12));
    const rotation = choice(p.rotation, [0, 90, 180, 270] as const);
    const [nativeWidth, nativeHeight] = catalog.dimensions_studs;
    const turned = rotation === 90 || rotation === 270;
    check(
      w === (turned ? nativeHeight : nativeWidth) &&
        h === (turned ? nativeWidth : nativeHeight) &&
        (Math.max(w, h) <= 4 || Math.min(w, h) <= 2) &&
        p.height_ldu === catalog.height_ldu &&
        p.top_connection === catalog.top_connection,
      "Invalid placement geometry for saved catalog piece.",
    );
    for (let row = y; row < y + h; row++) {
      for (let col = x; col < x + w; col++) {
        const index = row * width + col;
        const cell = cells[index];
        check(
          !covered[index] &&
            cell.placement_id === id &&
            cell.p === part &&
            cell.c === color,
        );
        covered[index] = 1;
      }
    }
    return {
      id,
      p: part,
      c: color,
      x,
      y,
      width: w,
      height: h,
      rotation,
      z: int(p.z, 0, 0),
      height_ldu: number(p.height_ldu, Number.MIN_VALUE, 1000),
      top_connection: choice(p.top_connection, ["stud", "flat"] as const),
    };
  });
  check(covered.every(Boolean) && data.piece_count === placements.length);
  return {
    width,
    height,
    cells,
    placements,
    catalog_entries,
    piece_count: placements.length,
    id: string(data.id, 128),
    render_revision: string(data.render_revision),
    asset_base_url: "",
    baseplate_size,
    baseplate_color_id,
    baseplate_rgb,
    fill_strategy:
      data.fill_strategy === undefined
        ? "balanced"
        : choice(data.fill_strategy, strategies),
  };
}
