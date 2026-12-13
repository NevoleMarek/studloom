import { useEffect, useRef } from "react";
import {
  pieceTypeColors,
  type PieceTypeCode,
  type PieceTypeMask,
} from "../lib/piece-type-mask";

export const markSize = 16;

function drawSwatch(canvas: HTMLCanvasElement | null, code: PieceTypeCode) {
  const ctx = canvas?.getContext("2d");
  if (!ctx || code === "0") return;
  ctx.clearRect(0, 0, markSize, markSize);
  if (code === "2") {
    for (const [radius, color] of [
      [3.5, "white"],
      [2, "black"],
    ] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(8, 8, radius, 0, 2 * Math.PI);
      ctx.fill();
    }
    return;
  }
  ctx.beginPath();
  ctx.moveTo(3, 13);
  ctx.lineTo(13, 3);
  if (code === "3") {
    ctx.moveTo(3, 3);
    ctx.lineTo(13, 13);
  }
  for (const [width, color] of [
    [3, "white"],
    [1, "black"],
  ] as const) {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
}

function paintMark(
  ctx: CanvasRenderingContext2D,
  stamp: HTMLCanvasElement | null,
  x: number,
  y: number,
  scale: number,
) {
  const left = Math.round(x * scale);
  const top = Math.round(y * scale);
  const width = Math.round((x + 1) * scale) - left;
  const height = Math.round((y + 1) * scale) - top;
  ctx.clearRect(left, top, width, height);
  const size = Math.min(width, height, markSize);
  if (stamp && size > 0)
    ctx.drawImage(
      stamp,
      left + Math.floor((width - size) / 2),
      top + Math.floor((height - size) / 2),
      size,
      size,
    );
}

export function useBrushCanvas(mask: PieceTypeMask, scale: number) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const marks = useRef<HTMLCanvasElement>(null);
  const stamps = useRef<(HTMLCanvasElement | null)[]>([]);
  const palette = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    for (const swatch of palette.current?.querySelectorAll("canvas") ?? []) {
      const code = swatch.dataset.type as PieceTypeCode;
      stamps.current[Number(code)] = swatch;
      drawSwatch(swatch, code);
    }
  }, []);
  const rendered = useRef<PieceTypeMask | null>(null);
  const renderedScale = useRef(-1);
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    const markContext = marks.current?.getContext("2d");
    if (
      !context ||
      (rendered.current === mask && renderedScale.current === scale)
    )
      return;
    renderedScale.current = scale;
    markContext?.clearRect(
      0,
      0,
      Math.round(mask.width * scale),
      Math.round(mask.height * scale),
    );
    rendered.current = mask;
    context.clearRect(0, 0, mask.width, mask.height);
    for (let y = 0; y < mask.height; y++)
      for (let x = 0; x < mask.width; x++) {
        const value = Number(mask.cells[y * mask.width + x]);
        if (value) {
          context.fillStyle = pieceTypeColors[value];
          context.fillRect(x, y, 1, 1);
          if (markContext)
            paintMark(markContext, stamps.current[value], x, y, scale);
        }
      }
  }, [mask, scale]);

  function redrawCells(cells: string[], redraw: Set<number>) {
    const context = canvas.current?.getContext("2d");
    const markContext = marks.current?.getContext("2d");
    for (const index of redraw) {
      const x = index % mask.width;
      const y = Math.floor(index / mask.width);
      const code = Number(cells[index]);
      if (context) {
        if (code === 0) context.clearRect(x, y, 1, 1);
        else {
          context.fillStyle = pieceTypeColors[code];
          context.fillRect(x, y, 1, 1);
        }
      }
      if (markContext)
        paintMark(
          markContext,
          code === 0 ? null : stamps.current[code],
          x,
          y,
          scale,
        );
    }
  }
  return { canvas, marks, palette, renderedRef: rendered, redrawCells };
}
