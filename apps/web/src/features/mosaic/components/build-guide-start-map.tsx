import { memo, useEffect, useRef } from "react";
import type { MosaicResponse } from "../lib/mosaic-types";
import type { StudPoint } from "../lib/piece-type-mask";

const StartingMapArtwork = memo(function StartingMapArtwork({
  mosaic,
}: {
  mosaic: MosaicResponse;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const colors = new Map<string, string | null>();
    for (const entry of mosaic.catalog_entries) {
      colors.set(`${entry.part_id}:${entry.color_id}`, entry.rgb);
    }
    ctx.fillStyle = `#${mosaic.baseplate_rgb}`;
    ctx.fillRect(0, 0, mosaic.width, mosaic.height);
    for (const piece of mosaic.placements) {
      ctx.fillStyle = `#${colors.get(`${piece.p}:${piece.c}`) ?? "A1A1AA"}`;
      ctx.fillRect(piece.x, piece.y, piece.width, piece.height);
    }
  }, [mosaic]);

  return (
    <foreignObject
      width={mosaic.width}
      height={mosaic.height}
      pointerEvents="none"
    >
      <canvas
        ref={canvas}
        width={mosaic.width}
        height={mosaic.height}
        className="block"
        style={{ imageRendering: "pixelated" }}
      />
    </foreignObject>
  );
});

export function BuildGuideStartMap({
  mosaic,
  start,
  busy,
  onChange,
}: {
  mosaic: MosaicResponse;
  start: StudPoint;
  busy: boolean;
  onChange: (point: StudPoint) => void;
}) {
  return (
    <svg
      role="img"
      aria-label="Starting point map; choose coordinates below or click a stud"
      viewBox={`0 0 ${mosaic.width} ${mosaic.height}`}
      className="mx-auto max-h-48 w-full cursor-crosshair"
      onClick={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        const scale = Math.min(
          box.width / mosaic.width,
          box.height / mosaic.height,
        );
        const x = Math.floor(
          (event.clientX - box.left - (box.width - scale * mosaic.width) / 2) /
            scale,
        );
        const y = Math.floor(
          (event.clientY - box.top - (box.height - scale * mosaic.height) / 2) /
            scale,
        );
        if (
          x >= 0 &&
          x < mosaic.width &&
          y >= 0 &&
          y < mosaic.height &&
          !busy
        ) {
          onChange({ x, y });
        }
      }}
    >
      <StartingMapArtwork mosaic={mosaic} />
      <circle
        cx={start.x + 0.5}
        cy={start.y + 0.5}
        r={Math.max(1, mosaic.width / 40)}
        fill="none"
        stroke="black"
        strokeWidth={6}
        vectorEffect="non-scaling-stroke"
      />
      <circle
        cx={start.x + 0.5}
        cy={start.y + 0.5}
        r={Math.max(1, mosaic.width / 40)}
        fill="none"
        stroke="white"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={`M${start.x - 2},${start.y + 0.5}h5M${start.x + 0.5},${start.y - 2}v5`}
        stroke="#D11130"
        strokeWidth={0.7}
      />
    </svg>
  );
}
