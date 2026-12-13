import type { PieceTypeMask } from "@lego-art/shared";

export type { PieceTypeMask } from "@lego-art/shared";

/** Row-major stud constraints: any, tile, plate, brick. */
export type PieceTypeCode = "0" | "1" | "2" | "3";
export type StudPoint = { x: number; y: number };

export const pieceTypeNames = ["Any", "Tile", "Plate", "Brick"] as const;
export const pieceTypeColors = ["transparent", "#0891b2", "#d97706", "#9333ea"];

export function emptyPieceTypeMask(
  width: number,
  height: number,
): PieceTypeMask {
  return { width, height, cells: "0".repeat(width * height) };
}

/** Nearest-neighbor sampling in normalized board coordinates. */
export function resizePieceTypeMask(
  mask: PieceTypeMask,
  width: number,
  height: number,
): PieceTypeMask {
  if (mask.width === width && mask.height === height) return mask;
  let cells = "";
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      cells +=
        mask.cells[
          Math.min(
            mask.height - 1,
            Math.floor(((y + 0.5) * mask.height) / height),
          ) *
            mask.width +
            Math.min(
              mask.width - 1,
              Math.floor(((x + 0.5) * mask.width) / width),
            )
        ];
  return { width, height, cells };
}

export function studAt(
  x: number,
  y: number,
  bounds: Pick<DOMRect, "left" | "top" | "width" | "height">,
  mask: PieceTypeMask,
): StudPoint {
  return {
    x: Math.max(
      0,
      Math.min(
        mask.width - 1,
        Math.floor(((x - bounds.left) / bounds.width) * mask.width),
      ),
    ),
    y: Math.max(
      0,
      Math.min(
        mask.height - 1,
        Math.floor(((y - bounds.top) / bounds.height) * mask.height),
      ),
    ),
  };
}

/** Half the painted span on either side of the center stud at this row. */
export function brushRowRadius(radius: number, rowOffset: number) {
  return Math.floor(Math.sqrt(radius * radius - rowOffset * rowOffset));
}

/** Integer line interpolation keeps fast mouse/touch strokes continuous. */
export function paintStrokeSegment(
  width: number,
  height: number,
  cells: string[],
  from: StudPoint,
  to: StudPoint,
  type: PieceTypeCode,
  size: number,
  onPaint?: (x: number, y: number) => void,
): boolean {
  let changed = false;
  let { x, y } = from;
  const dx = Math.abs(to.x - x),
    dy = -Math.abs(to.y - y);
  const sx = x < to.x ? 1 : -1,
    sy = y < to.y ? 1 : -1;
  let error = dx + dy;
  const radius = Math.floor(size / 2);
  while (true) {
    for (
      let by = Math.max(0, y - radius);
      by <= Math.min(height - 1, y + radius);
      by++
    ) {
      const span = brushRowRadius(radius, by - y);
      for (
        let bx = Math.max(0, x - span);
        bx <= Math.min(width - 1, x + span);
        bx++
      ) {
        const index = by * width + bx;
        if (cells[index] === type) continue;
        cells[index] = type;
        changed = true;
        onPaint?.(bx, by);
      }
    }
    if (x === to.x && y === to.y) break;
    const twice = error * 2;
    if (twice >= dy) {
      error += dy;
      x += sx;
    }
    if (twice <= dx) {
      error += dx;
      y += sy;
    }
  }
  return changed;
}

export function paintPieceTypeLine(
  mask: PieceTypeMask,
  from: StudPoint,
  to: StudPoint,
  type: PieceTypeCode,
  size: number,
): PieceTypeMask {
  const cells = mask.cells.split("");
  return paintStrokeSegment(
    mask.width,
    mask.height,
    cells,
    from,
    to,
    type,
    size,
  )
    ? { ...mask, cells: cells.join("") }
    : mask;
}

/** Both corners are studs, and both belong to the selected area. */
export function studRectangle(a: StudPoint, b: StudPoint) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x) + 1,
    height: Math.abs(a.y - b.y) + 1,
  };
}

export function fillPieceTypeRectangle(
  mask: PieceTypeMask,
  a: StudPoint,
  b: StudPoint,
  type: PieceTypeCode,
): PieceTypeMask {
  const area = studRectangle(a, b);
  const cells = mask.cells.split("");
  for (let row = area.y; row < area.y + area.height; row++) {
    const start = row * mask.width + area.x;
    cells.fill(type, start, start + area.width);
  }
  return { ...mask, cells: cells.join("") };
}
