import { useCallback, useRef, useState } from "react";
import { studRectangle, type StudPoint } from "../lib/piece-type-mask";

type PointerCapture = { id: number; target: HTMLDivElement };

export function useStudRectangle(width: number, height: number) {
  const overlay = useRef<SVGSVGElement>(null);
  const selection = useRef<{
    anchor: StudPoint;
    last: StudPoint;
    pointer?: PointerCapture;
  } | null>(null);
  const [keyboardArea, setKeyboardArea] = useState<ReturnType<
    typeof studRectangle
  > | null>(null);
  const animation = useRef<number | null>(null);

  function show() {
    const selected = selection.current;
    const element = overlay.current;
    if (!selected || !element) return;
    const area = studRectangle(selected.anchor, selected.last);
    Object.assign(element.style, {
      left: `${(area.x * 100) / width}%`,
      top: `${(area.y * 100) / height}%`,
      width: `${(area.width * 100) / width}%`,
      height: `${(area.height * 100) / height}%`,
      display: "block",
    });
    if (!selected.pointer) setKeyboardArea(area);
  }

  function begin(anchor: StudPoint, pointer?: PointerCapture) {
    selection.current = { anchor, last: anchor, pointer };
    show();
  }

  function extend(point: StudPoint) {
    const selected = selection.current;
    if (
      !selected ||
      (point.x === selected.last.x && point.y === selected.last.y)
    )
      return;
    selected.last = point;
    if (!selected.pointer) show();
    else if (animation.current === null)
      animation.current = requestAnimationFrame(() => {
        animation.current = null;
        show();
      });
  }

  const close = useCallback(() => {
    const selected = selection.current;
    if (!selected) return;
    selection.current = null;
    if (animation.current !== null) cancelAnimationFrame(animation.current);
    animation.current = null;
    if (overlay.current) overlay.current.style.display = "none";
    const pointer = selected.pointer;
    if (!pointer) setKeyboardArea(null);
    if (pointer?.target.hasPointerCapture?.(pointer.id))
      pointer.target.releasePointerCapture(pointer.id);
    return selected;
  }, []);

  return { overlay, selection, keyboardArea, begin, extend, close };
}
