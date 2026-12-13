import { useId } from "react";
import type {
  MosaicPlacement,
  PieceShapeProfile,
  TileCatalogEntry,
} from "../lib/mosaic-types";
import { pieceFace } from "./piece-face";
import { PieceArtwork } from "./piece-artwork";

type Props = {
  entry?: TileCatalogEntry;
  width: number;
  height: number;
  rotation?: MosaicPlacement["rotation"];
  heightLdu?: number;
  topConnection?: "flat" | "stud" | null;
  profile?: PieceShapeProfile | null;
};

/** The parent reserves the collision envelope; only the physical top is filled. */
export function PieceShape({
  entry,
  width,
  height,
  rotation = 0,
  heightLdu = entry?.height_ldu ?? 8,
  topConnection = entry?.top_connection,
  profile = entry?.shape_profile,
}: Props) {
  const id = useId().replace(/:/g, "");
  const {
    canonicalWidth,
    canonicalHeight,
    face,
    studs,
    color,
    surface,
    plateau,
  } = pieceFace(width, height, rotation, entry, topConnection, profile);
  const transform = {
    0: undefined,
    90: `translate(${width} 0) rotate(90)`,
    180: `translate(${width} ${height}) rotate(180)`,
    270: `translate(0 ${height}) rotate(270)`,
  }[rotation];
  return (
    <>
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox={`0 0 ${width} ${height}`}
        className="pointer-events-none absolute inset-0 h-full w-full"
        data-piece-surface={surface}
        data-height-ldu={heightLdu}
      >
        <defs>
          <clipPath id={`${id}-top`}>
            <path d={face} clipRule="evenodd" />
          </clipPath>
          {surface !== "flat" && (
            <linearGradient id={`${id}-slope`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="black" stopOpacity=".22" />
              {surface === "curved" && (
                <stop offset=".55" stopColor="white" stopOpacity=".32" />
              )}
              <stop offset="1" stopColor="white" stopOpacity=".12" />
            </linearGradient>
          )}
        </defs>
        <g transform={transform}>
          <path
            d={face}
            fill={color}
            fillRule="evenodd"
            stroke="#0006"
            strokeWidth=".035"
            strokeLinejoin="round"
          />
          <g clipPath={`url(#${id}-top)`}>
            {surface !== "flat" && (
              <>
                <rect
                  width={canonicalWidth}
                  height={plateau}
                  fill={`url(#${id}-slope)`}
                />
                {plateau < canonicalHeight && (
                  <path
                    d={`M0,${plateau}H${canonicalWidth}`}
                    fill="none"
                    stroke="#0004"
                    strokeWidth=".025"
                  />
                )}
              </>
            )}
            <path
              d={`M0,${canonicalHeight - 0.04}H${canonicalWidth}`}
              stroke="#0004"
              strokeWidth={Math.min(0.16, heightLdu / 200)}
            />
            {studs.map(([x, y], index) => (
              <g key={index}>
                <circle cx={x + 0.025} cy={y + 0.035} r=".315" fill="#0003" />
                <circle
                  cx={x}
                  cy={y}
                  r=".3"
                  fill={color}
                  stroke="#0005"
                  strokeWidth=".03"
                />
                <path
                  d={`M${x - 0.235},${y + 0.04}A.24,.24 0 0 1 ${x + 0.04},${y - 0.235}`}
                  fill="none"
                  stroke="#fff6"
                  strokeWidth=".035"
                />
              </g>
            ))}
          </g>
        </g>
      </svg>
      {entry?.artwork && <PieceArtwork entry={entry} rotation={rotation} />}
    </>
  );
}
