import type { RefObject } from "react";
import {
  pieceTypeColors,
  pieceTypeNames,
  type PieceTypeCode,
} from "../lib/piece-type-mask";
import { EditorToolbar } from "./editor-toolbar";
import { markSize } from "./use-brush-canvas";
export type Brush = { type: PieceTypeCode; size: number };
export type BrushTool = "Round brush" | "Rectangle";
type Props = {
  brush: Brush;
  tool: BrushTool;
  changeTool: (shape: BrushTool) => void;
  changeBrush: (brush: Brush) => void;
  palette: RefObject<HTMLFieldSetElement | null>;
  maskOnly: boolean;
  toggleMaskOnly: () => void;
  enlarged: boolean;
  panWithTouch: boolean;
  setPanWithTouch: (value: boolean) => void;
  canUndo: boolean;
  canRedo: boolean;
  canClear: boolean;
  travel: (direction: "undo" | "redo") => void;
  clear: () => void;
};
export function BrushToolbar({
  brush: { type, size },
  tool,
  changeTool,
  changeBrush,
  palette,
  maskOnly,
  toggleMaskOnly,
  enlarged,
  panWithTouch,
  setPanWithTouch,
  canUndo,
  canRedo,
  canClear,
  travel,
  clear,
}: Props) {
  return (
    <EditorToolbar label="Brush controls" className="piece-brush-toolbar">
      <fieldset className="piece-brush-types max-w-full min-w-0">
        <legend className="field-label">Tool</legend>
        {(["Round brush", "Rectangle"] as const).map((shape) => (
          <button
            key={shape}
            type="button"
            className="button secondary"
            aria-pressed={tool === shape}
            onClick={() => changeTool(shape)}
          >
            {shape}
          </button>
        ))}
      </fieldset>
      {tool === "Round brush" && (
        <label className="field-label w-28 max-w-full">
          Size · {size} {size === 1 ? "stud" : "studs"}
          <input
            type="range"
            aria-label="Brush size"
            aria-valuetext={`${size} ${size === 1 ? "stud" : "studs"}`}
            min={1}
            max={15}
            step={2}
            value={size}
            onChange={(event) =>
              changeBrush({ type, size: Number(event.target.value) })
            }
          />
        </label>
      )}
      <fieldset ref={palette} className="piece-brush-types max-w-full min-w-0">
        <legend className="field-label">Piece type</legend>
        {(["1", "2", "3", "0"] as PieceTypeCode[]).map((code) => (
          <button
            key={code}
            type="button"
            className="button secondary"
            aria-label={code === "0" ? "Any / Erase" : undefined}
            aria-pressed={type === code}
            title={
              code === "0"
                ? "Erase constraints; allow any selected piece"
                : `${pieceTypeNames[Number(code)]}: ${code === "1" ? "thin, smooth" : code === "2" ? "thin, studded" : "tall, studded"}`
            }
            onClick={() => changeBrush({ type: code, size })}
          >
            <canvas
              data-type={code}
              width={markSize}
              height={markSize}
              aria-hidden="true"
              className="piece-brush-swatch"
              style={{ background: pieceTypeColors[Number(code)] }}
            />
            {code === "0" ? (
              <span>
                Any<span className="max-sm:hidden"> / Erase</span>
              </span>
            ) : (
              pieceTypeNames[Number(code)]
            )}
          </button>
        ))}
      </fieldset>
      <button
        type="button"
        className="button secondary"
        aria-pressed={maskOnly}
        onClick={toggleMaskOnly}
      >
        Mask only
      </button>
      {enlarged && (
        <label className="piece-brush-pan">
          <input
            type="checkbox"
            checked={panWithTouch}
            onChange={(event) => setPanWithTouch(event.target.checked)}
          />{" "}
          Pan with touch
        </label>
      )}
      <div
        role="group"
        aria-label="Brush history"
        className="piece-brush-history"
      >
        <button
          type="button"
          className="button secondary"
          disabled={!canUndo}
          onClick={() => travel("undo")}
        >
          Undo
        </button>
        <button
          type="button"
          className="button secondary"
          disabled={!canRedo}
          onClick={() => travel("redo")}
        >
          Redo
        </button>
        <button
          type="button"
          className="button secondary"
          disabled={!canClear}
          onClick={clear}
        >
          Clear brush
        </button>
      </div>
    </EditorToolbar>
  );
}
