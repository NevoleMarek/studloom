import {
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useState,
  type Ref,
} from "react";
import type { ImageCropRect } from "../lib/image-crop";
import {
  emptyPieceTypeMask,
  pieceTypeColors,
  pieceTypeNames,
  type PieceTypeMask,
} from "../lib/piece-type-mask";
import { BrushToolbar, type Brush, type BrushTool } from "./brush-toolbar";
import { markSize } from "./use-brush-canvas";
import { brushOutline } from "./use-brush-cursor";
import { useBrushInteraction } from "./use-brush-interaction";
type Props = {
  initialBrush?: Brush;
  onBrushChange?: (brush: Brush) => void;
  src: string;
  crop: ImageCropRect;
  mask: PieceTypeMask;
  onChange: (mask: PieceTypeMask) => void;
  onInteractionStart: () => void;
  onStrokeDirty?: () => void;
  finishStrokeRef?: Ref<() => void>;
  onInteractionEnd: () => void;
};

export function PieceTypeBrush({
  initialBrush,
  onBrushChange,
  src,
  crop,
  mask,
  onChange,
  onInteractionStart,
  onStrokeDirty,
  finishStrokeRef,
  onInteractionEnd,
}: Props) {
  const instructions = useId();
  const [{ type, size }, setBrush] = useState<Brush>(
    initialBrush ?? { type: "0", size: 1 },
  );
  function changeBrush(next: Brush) {
    setBrush(next);
    onBrushChange?.(next);
  }
  const [tool, setTool] = useState<BrushTool>("Round brush");
  const cursorSize = tool === "Rectangle" ? 1 : size;
  const outline = useMemo(() => brushOutline(cursorSize), [cursorSize]);
  const [maskOnly, setMaskOnly] = useState(false);
  const [panWithTouch, setPanWithTouch] = useState(false);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const fitScale = Math.min(
    viewport.width / mask.width,
    viewport.height / mask.height,
  );
  const scale = maskOnly ? Math.max(markSize, fitScale) : fitScale;
  const enlarged = maskOnly && scale > fitScale;
  const touchPan = enlarged && panWithTouch;
  const boardWidth = mask.width * scale;
  const boardHeight = mask.height * scale;
  const {
    active,
    history,
    stage,
    boardEvents,
    cellEvents,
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
  } = useBrushInteraction({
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
  });
  useImperativeHandle(finishStrokeRef, () => finish, [finish]);
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    function measure(width: number, height: number) {
      finish();
      setViewport((previous) =>
        previous.width === width && previous.height === height
          ? previous
          : { width, height },
      );
    }
    function refresh() {
      const bounds = element!.getBoundingClientRect();
      measure(bounds.width, bounds.height);
    }
    const observer = new ResizeObserver(([entry]) => {
      if (entry) measure(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(element);
    window.addEventListener("resize", refresh);
    refresh();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", refresh);
    };
  }, [finish, stage]);

  const activeType =
    pieceTypeNames[Number(mask.cells[active.y * mask.width + active.x])];

  return (
    <div className="piece-brush-editor">
      <BrushToolbar
        brush={{ type, size }}
        tool={tool}
        changeTool={(shape) => {
          finish();
          setTool(shape);
        }}
        changeBrush={changeBrush}
        palette={palette}
        maskOnly={maskOnly}
        toggleMaskOnly={() => {
          finish();
          setMaskOnly(!maskOnly);
        }}
        enlarged={enlarged}
        panWithTouch={panWithTouch}
        setPanWithTouch={setPanWithTouch}
        canUndo={!!history.undo.length}
        canRedo={!!history.redo.length}
        canClear={/[123]/.test(mask.cells)}
        travel={travel}
        clear={() => edit(emptyPieceTypeMask(mask.width, mask.height))}
      />
      <p id={instructions} className="piece-brush-instructions">
        Paint where each piece type belongs. Tile: thin and smooth · Plate: thin
        with studs · Brick: tall with studs. The mask follows the board when you
        change the crop. Arrow keys move one stud.{" "}
        {tool === "Rectangle"
          ? "Drag to fill a rectangle, or press Space or Enter at each corner. Escape cancels."
          : "Space paints. Delete erases."}
      </p>
      <div ref={stage} className="piece-brush-stage" data-mask-only={maskOnly}>
        <div
          className="piece-brush-board"
          role="grid"
          aria-label="Piece type brush"
          aria-rowcount={mask.height}
          aria-colcount={mask.width}
          aria-describedby={instructions}
          style={{
            width: boardWidth,
            height: boardHeight,
            touchAction: touchPan ? "pan-x pan-y pinch-zoom" : undefined,
          }}
          {...boardEvents}
        >
          {!maskOnly && (
            <img
              src={src}
              alt="Cropped source for piece type painting"
              width={1}
              height={1}
              draggable={false}
              className="piece-brush-source"
              style={{
                left: `${(-crop.x / crop.width) * 100}%`,
                top: `${(-crop.y / crop.height) * 100}%`,
                width: `${100 / crop.width}%`,
                height: `${100 / crop.height}%`,
              }}
            />
          )}
          <canvas
            className="piece-brush-wash"
            ref={canvas}
            width={mask.width}
            height={mask.height}
            aria-hidden="true"
          />
          <canvas
            className="piece-brush-marks"
            ref={marks}
            width={Math.round(boardWidth)}
            height={Math.round(boardHeight)}
            aria-hidden="true"
          />
          {tool === "Rectangle" && (
            <svg
              ref={rectangleOverlay}
              className="piece-brush-rectangle"
              aria-hidden="true"
              style={{ display: "none" }}
            >
              <rect
                width="100%"
                height="100%"
                fill={type === "0" ? "white" : pieceTypeColors[Number(type)]}
                fillOpacity="0.3"
                stroke="white"
                strokeWidth="5"
              />
              <rect
                width="100%"
                height="100%"
                fill="none"
                stroke="black"
                strokeWidth="2"
                strokeDasharray="4 3"
              />
            </svg>
          )}
          <svg
            ref={cursor}
            aria-hidden="true"
            className="piece-brush-cursor"
            viewBox={`0 0 ${cursorSize} ${cursorSize}`}
            style={{
              width: `${(100 * cursorSize) / mask.width}%`,
              height: `${(100 * cursorSize) / mask.height}%`,
            }}
          >
            <path
              d={outline}
              fill="white"
              fillOpacity="0.1"
              stroke="white"
              strokeWidth="3"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={outline}
              fill="none"
              stroke="black"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <div role="row" aria-rowindex={active.y + 1}>
            <button
              ref={cell}
              type="button"
              role="gridcell"
              className="piece-brush-cell"
              aria-colindex={active.x + 1}
              aria-label={`Row ${active.y + 1}, column ${active.x + 1}: ${activeType}`}
              {...cellEvents}
              style={{
                left: `${(active.x / mask.width) * 100}%`,
                top: `${(active.y / mask.height) * 100}%`,
                width: `${100 / mask.width}%`,
                height: `${100 / mask.height}%`,
              }}
            />
          </div>
        </div>
      </div>
      <p className="secondary-text" aria-live="polite">
        Row {active.y + 1}, column {active.x + 1}: {activeType}. {mask.width} ×{" "}
        {mask.height} studs.{" "}
        {keyboardArea && (
          <span className="sr-only">
            Rectangle, {keyboardArea.width} × {keyboardArea.height} studs.
          </span>
        )}
      </p>
    </div>
  );
}
