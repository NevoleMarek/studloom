import { createBrushStroke } from "./brush-stroke";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type PointerEvent,
  type KeyboardEvent,
} from "react";
import { useStudRectangle } from "./use-stud-rectangle";
import { useBrushCursor } from "./use-brush-cursor";
import { useBrushCanvas } from "./use-brush-canvas";
import {
  fillPieceTypeRectangle,
  paintPieceTypeLine,
  studAt,
  type PieceTypeCode,
  type PieceTypeMask,
  type StudPoint,
} from "../lib/piece-type-mask";
import type { Brush, BrushTool } from "./brush-toolbar";

export function useBrushInteraction({
  mask,
  type,
  size,
  tool,
  maskOnly,
  touchPan,
  scale,
  onChange,
  onInteractionStart,
  onInteractionEnd,
  onStrokeDirty,
}: Brush & {
  mask: PieceTypeMask;
  tool: BrushTool;
  maskOnly: boolean;
  touchPan: boolean;
  scale: number;
  onChange: (next: PieceTypeMask) => void;
  onInteractionStart: () => void;
  onInteractionEnd: () => void;
  onStrokeDirty?: () => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const {
    selection: rectangleSelection,
    overlay: rectangleOverlay,
    keyboardArea,
    begin: beginRectangle,
    extend: extendRectangle,
    close: closeRectangle,
  } = useStudRectangle(mask.width, mask.height);
  const [active, setActive] = useState<StudPoint>({ x: 0, y: 0 });
  const [history, setHistory] = useState<{
    undo: PieceTypeMask[];
    redo: PieceTypeMask[];
  }>({ undo: [], redo: [] });
  const current = useRef(mask);
  useEffect(() => {
    current.current = mask;
  }, [mask]);
  const cell = useRef<HTMLButtonElement>(null);
  const { cursor, positionCursor, hideCursor } = useBrushCursor(
    mask.width,
    mask.height,
  );
  const { canvas, marks, palette, renderedRef, redrawCells } = useBrushCanvas(
    mask,
    scale,
  );
  const drag = useRef<ReturnType<typeof createBrushStroke> | null>(null);
  const ended = useRef(onInteractionEnd);
  const changed = useRef(onChange);
  useEffect(() => {
    ended.current = onInteractionEnd;
    changed.current = onChange;
  }, [onInteractionEnd, onChange]);
  const finish = useCallback(() => {
    const selected = closeRectangle();
    if (selected) {
      if (selected.pointer) setActive(selected.last);
      ended.current();
    }
    const stroke = drag.current;
    if (!stroke) return;
    if (stroke.animation !== null) cancelAnimationFrame(stroke.animation);
    stroke.flush();
    drag.current = null;
    if (stroke.changed) {
      const next = { ...stroke.before, cells: stroke.cells.join("") };
      current.current = next;
      renderedRef.current = next;
      changed.current(next);
      setHistory((h) => ({
        undo: [...h.undo.slice(-49), stroke.before],
        redo: [],
      }));
    }
    setActive(stroke.last);
    if (stroke.target.hasPointerCapture?.(stroke.id))
      stroke.target.releasePointerCapture(stroke.id);
    ended.current();
  }, [closeRectangle, renderedRef]);
  useEffect(() => {
    window.addEventListener("blur", finish);
    return () => {
      window.removeEventListener("blur", finish);
      // A replacement board or image owns a different mask.
      if (closeRectangle() || drag.current) {
        if (drag.current?.animation != null)
          cancelAnimationFrame(drag.current.animation);
        drag.current = null;
        ended.current();
      }
    };
  }, [finish, closeRectangle]);
  function publish(next: PieceTypeMask) {
    if (next.cells === current.current.cells) return;
    current.current = next;
    onChange(next);
  }
  function edit(next: PieceTypeMask) {
    if (next.cells === current.current.cells) return;
    const before = current.current;
    setHistory((h) => ({ undo: [...h.undo.slice(-49), before], redo: [] }));
    publish(next);
    onInteractionEnd();
  }
  function down(event: PointerEvent<HTMLDivElement>) {
    if (touchPan && event.pointerType === "touch") return;
    if (
      event.button !== 0 ||
      event.isPrimary === false ||
      drag.current ||
      rectangleSelection.current
    )
      return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    event.preventDefault();
    cell.current?.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = studAt(event.clientX, event.clientY, bounds, current.current);
    onInteractionStart();
    if (tool === "Rectangle") {
      beginRectangle(point, {
        id: event.pointerId,
        target: event.currentTarget,
      });
      positionCursor(point);
      return;
    }
    drag.current = createBrushStroke(
      event.pointerId,
      event.currentTarget,
      point,
      current.current,
      redrawCells,
    );
    drag.current.paint(point, { type, size }, onStrokeDirty, true);
    positionCursor(point);
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const selected = rectangleSelection.current;
    if (selected) {
      if (selected.pointer?.id !== event.pointerId) return;
      const point = studAt(
        event.clientX,
        event.clientY,
        event.currentTarget.getBoundingClientRect(),
        mask,
      );
      extendRectangle(point);
      positionCursor(point, true);
      return;
    }
    const stroke = drag.current;
    if (!stroke) {
      if (event.pointerType !== "touch") {
        positionCursor(
          studAt(
            event.clientX,
            event.clientY,
            event.currentTarget.getBoundingClientRect(),
            mask,
          ),
          true,
        );
      }
      return;
    }
    if (stroke.id !== event.pointerId) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    for (const sample of event.nativeEvent.getCoalescedEvents?.() ?? []) {
      stroke.paint(
        studAt(sample.clientX, sample.clientY, bounds, mask),
        { type, size },
        onStrokeDirty,
      );
    }
    const point = studAt(event.clientX, event.clientY, bounds, current.current);
    stroke.paint(point, { type, size }, onStrokeDirty);
    positionCursor(point, true);
  }
  function applyRectangle(point: StudPoint, code: PieceTypeCode) {
    const selected = closeRectangle();
    if (!selected) return;
    const next = fillPieceTypeRectangle(
      current.current,
      selected.anchor,
      point,
      code,
    );
    if (next.cells === current.current.cells) onInteractionEnd();
    else edit(next);
    setActive(point);
    positionCursor(point);
  }
  function keys(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Escape" && rectangleSelection.current) {
      event.preventDefault();
      finish();
      return;
    }
    if (drag.current || rectangleSelection.current?.pointer) return;
    const dx =
      event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    const dy = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
    if (dx || dy || event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const next = {
        x:
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? mask.width - 1
              : Math.max(0, Math.min(mask.width - 1, active.x + dx)),
        y: Math.max(0, Math.min(mask.height - 1, active.y + dy)),
      };
      if (maskOnly && stage.current) {
        const viewport = stage.current;
        const left = next.x * scale;
        const top = next.y * scale;
        viewport.scrollLeft = Math.min(
          left,
          Math.max(viewport.scrollLeft, left + scale - viewport.clientWidth),
        );
        viewport.scrollTop = Math.min(
          top,
          Math.max(viewport.scrollTop, top + scale - viewport.clientHeight),
        );
      }
      extendRectangle(next);
      setActive(next);
      positionCursor(next);
    } else if ([" ", "Enter", "Delete", "Backspace"].includes(event.key)) {
      event.preventDefault();
      if (tool === "Rectangle") {
        if (event.repeat) return;
        if (rectangleSelection.current) {
          applyRectangle(
            active,
            event.key === "Delete" || event.key === "Backspace" ? "0" : type,
          );
        } else if (event.key === "Delete" || event.key === "Backspace") {
          edit(fillPieceTypeRectangle(current.current, active, active, "0"));
        } else {
          onInteractionStart();
          beginRectangle(active);
        }
        return;
      }
      edit(
        paintPieceTypeLine(
          current.current,
          active,
          active,
          event.key === "Delete" || event.key === "Backspace" ? "0" : type,
          size,
        ),
      );
    }
  }
  function travel(direction: "undo" | "redo") {
    if (drag.current) return;
    const next = history[direction].at(-1);
    if (!next) return;
    const other = direction === "undo" ? "redo" : "undo";
    setHistory({
      ...history,
      [direction]: history[direction].slice(0, -1),
      [other]: [...history[other], current.current],
    });
    publish(next);
    onInteractionEnd();
  }

  const boardEvents = {
    onPointerDown: down,
    onPointerMove: move,
    onPointerEnter: move,
    onPointerLeave: hideCursor,
    onPointerUp: (event) => {
      const pointer = rectangleSelection.current?.pointer;
      if (pointer && pointer.id === event.pointerId) {
        applyRectangle(
          studAt(
            event.clientX,
            event.clientY,
            event.currentTarget.getBoundingClientRect(),
            mask,
          ),
          type,
        );
        if (event.pointerType === "touch") hideCursor();
      } else if (drag.current?.id === event.pointerId) {
        move(event);
        finish();
        if (event.pointerType === "touch") hideCursor();
      }
    },
    onPointerCancel: (event) => {
      if (
        drag.current?.id === event.pointerId ||
        rectangleSelection.current?.pointer?.id === event.pointerId
      ) {
        finish();
        hideCursor();
      }
    },
    onLostPointerCapture: (event) => {
      if (
        drag.current?.id === event.pointerId ||
        rectangleSelection.current?.pointer?.id === event.pointerId
      )
        finish();
    },
  } satisfies HTMLAttributes<HTMLDivElement>;
  const cellEvents = {
    onKeyDown: keys,
    onFocus: () => positionCursor(active),
    onBlur: () => {
      hideCursor();
      if (rectangleSelection.current && !rectangleSelection.current.pointer)
        finish();
    },
  } satisfies HTMLAttributes<HTMLButtonElement>;
  return {
    active,
    history,
    stage,
    canvas,
    marks,
    palette,
    cursor,
    cell,
    rectangleOverlay,
    keyboardArea,
    finish,
    travel,
    edit,
    boardEvents,
    cellEvents,
  };
}
