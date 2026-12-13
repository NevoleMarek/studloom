import {
  useCallback,
  useEffect,
  useRef,
  type PointerEvent,
  type RefObject,
} from "react";
import type { CollectionsWidth } from "./use-collections-width";

export function CollectionsResizeHandle({
  sizing,
  dialogRef,
}: {
  sizing: CollectionsWidth;
  dialogRef: RefObject<HTMLDivElement | null>;
}) {
  const resizeRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    pointerId: number;
    x: number;
    width: number;
    latestWidth: number;
  } | null>(null);
  const frame = useRef<number | null>(null);
  const commitWidth = sizing.resize;
  function paintWidth(width: number) {
    if (dialogRef.current) dialogRef.current.style.width = `${width}px`;
    resizeRef.current?.setAttribute("aria-valuenow", String(width));
    resizeRef.current?.setAttribute("aria-valuetext", `${width} pixels wide`);
  }
  const stopResize = useCallback(() => {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    dialogRef.current?.style.removeProperty("width");
    dialogRef.current?.removeAttribute("data-resizing");
    resizeRef.current?.setAttribute(
      "aria-valuenow",
      String(current.latestWidth),
    );
    resizeRef.current?.setAttribute(
      "aria-valuetext",
      `${current.latestWidth} pixels wide`,
    );
    commitWidth(current.latestWidth);
    if (resizeRef.current?.hasPointerCapture(current.pointerId))
      resizeRef.current.releasePointerCapture(current.pointerId);
  }, [commitWidth, dialogRef]);
  useEffect(() => {
    const handle = resizeRef.current;
    window.addEventListener("blur", stopResize);
    window.addEventListener("resize", stopResize);
    return () => {
      window.removeEventListener("blur", stopResize);
      window.removeEventListener("resize", stopResize);
      const pointer = drag.current?.pointerId;
      stopResize();
      if (pointer !== undefined && handle?.hasPointerCapture(pointer))
        handle.releasePointerCapture(pointer);
    };
  }, [sizing.enabled, stopResize]);
  function startResize(event: PointerEvent<HTMLDivElement>) {
    if (drag.current || event.button !== 0 || event.isPrimary === false) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      width: sizing.width,
      latestWidth: sizing.width,
    };
    dialogRef.current?.setAttribute("data-resizing", "true");
  }
  function trackResize(event: PointerEvent<HTMLDivElement>, finish = false) {
    const current = drag.current;
    if (current?.pointerId !== event.pointerId) return;
    current.latestWidth = sizing.clamp(
      current.width + current.x - event.clientX,
    );
    if (finish) stopResize();
    else if (frame.current === null) {
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        if (drag.current) paintWidth(drag.current.latestWidth);
      });
    }
  }
  if (!sizing.enabled || sizing.max <= sizing.min) return null;
  return (
    <div
      ref={resizeRef}
      role="separator"
      tabIndex={0}
      aria-label="Resize Collections"
      aria-orientation="vertical"
      aria-valuemin={sizing.min}
      aria-valuemax={sizing.max}
      aria-valuenow={sizing.width}
      aria-valuetext={`${sizing.width} pixels wide`}
      title="Drag to resize Collections, or use Left and Right arrow keys"
      className="collections-resize-handle"
      onPointerDown={startResize}
      onPointerMove={(event) => trackResize(event)}
      onPointerUp={(event) => trackResize(event, true)}
      onPointerCancel={(event) => {
        if (drag.current?.pointerId === event.pointerId) stopResize();
      }}
      onLostPointerCapture={(event) => {
        if (drag.current?.pointerId === event.pointerId) stopResize();
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        sizing.resize(sizing.width + (event.key === "ArrowLeft" ? 32 : -32));
      }}
    />
  );
}
