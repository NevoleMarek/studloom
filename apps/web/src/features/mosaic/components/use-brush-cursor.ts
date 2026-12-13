import { useEffect, useRef } from "react";
import { brushRowRadius, type StudPoint } from "../lib/piece-type-mask";

export function brushOutline(size: number) {
  const radius = Math.floor(size / 2);
  const left: string[] = [];
  const right: string[] = [];
  for (let row = 0; row < size; row++) {
    const span = brushRowRadius(radius, row - radius);
    left.push(`${radius - span},${row} ${radius - span},${row + 1}`);
    right.unshift(
      `${radius + span + 1},${row + 1} ${radius + span + 1},${row}`,
    );
  }
  return `M${left.join(" ")} ${right.join(" ")}Z`;
}

export function useBrushCursor(width: number, height: number) {
  const cursor = useRef<SVGSVGElement>(null);
  const cursorPoint = useRef<StudPoint | null>(null);
  const cursorFrame = useRef<number | null>(null);
  function positionCursor(point: StudPoint, track = false) {
    const previous = cursorPoint.current;
    if (point.x === previous?.x && point.y === previous.y) return;
    cursorPoint.current = point;
    function draw() {
      cursorFrame.current = null;
      const element = cursor.current;
      const next = cursorPoint.current;
      if (!element || !next) return;
      element.style.left = `${((next.x + 0.5) / width) * 100}%`;
      element.style.top = `${((next.y + 0.5) / height) * 100}%`;
      element.style.visibility = "visible";
    }
    if (track) {
      if (cursorFrame.current === null)
        cursorFrame.current = requestAnimationFrame(draw);
    } else {
      if (cursorFrame.current !== null)
        cancelAnimationFrame(cursorFrame.current);
      draw();
    }
  }
  function hideCursor() {
    if (cursorFrame.current !== null) cancelAnimationFrame(cursorFrame.current);
    cursorFrame.current = null;
    cursorPoint.current = null;
    if (cursor.current) cursor.current.style.visibility = "hidden";
  }
  useEffect(
    () => () => {
      if (cursorFrame.current !== null)
        cancelAnimationFrame(cursorFrame.current);
    },
    [],
  );
  return { cursor, positionCursor, hideCursor };
}
