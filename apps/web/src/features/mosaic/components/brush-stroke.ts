import {
  paintStrokeSegment,
  type PieceTypeMask,
  type StudPoint,
} from "../lib/piece-type-mask";
import type { Brush } from "./brush-toolbar";

export function createBrushStroke(
  id: number,
  target: HTMLDivElement,
  point: StudPoint,
  before: PieceTypeMask,
  redrawCells: (cells: string[], indices: Set<number>) => void,
) {
  const redraw = new Set<number>();
  const stroke = {
    id,
    target,
    before,
    cells: before.cells.split(""),
    last: point,
    changed: false,
    animation: null as number | null,
    flush,
    paint,
  };
  function flush() {
    if (!redraw.size) return;
    redrawCells(stroke.cells, redraw);
    redraw.clear();
  }
  function paint(
    next: StudPoint,
    brush: Brush,
    onDirty?: () => void,
    initial = false,
  ) {
    if (!initial && stroke.last.x === next.x && stroke.last.y === next.y)
      return;
    const touched = paintStrokeSegment(
      before.width,
      before.height,
      stroke.cells,
      stroke.last,
      next,
      brush.type,
      brush.size,
      (x, y) => redraw.add(y * before.width + x),
    );
    if (touched && !stroke.changed) {
      stroke.changed = true;
      onDirty?.();
    }
    stroke.last = next;
    if (redraw.size && stroke.animation === null)
      stroke.animation = requestAnimationFrame(() => {
        stroke.animation = null;
        flush();
      });
  }
  return stroke;
}
