import type { ReactNode } from "react";
import type { BrickFamily } from "../lib/mosaic-types";

const face = {
  top: "#e5e9ed",
  left: "#b2bcc6",
  right: "#8593a2",
  edge: "#617181",
};

function Stud({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-3.3-2v2a3.3 1.7 0 0 0 6.6 0v-2" fill={face.left} />
      <ellipse cy="-2" rx="3.3" ry="1.7" fill="#f5f7f9" />
    </g>
  );
}

function SquarePiece({
  height,
  children,
}: {
  height: number;
  children?: ReactNode;
}) {
  return (
    <>
      <path d={`M6 22 24 31v${height}L6 ${22 + height}Z`} fill={face.left} />
      <path d={`m24 31 18-9v${height}l-18 9Z`} fill={face.right} />
      <path d="m24 13 18 9-18 9-18-9Z" fill={face.top} />
      {children}
    </>
  );
}

function FourStuds() {
  return (
    <>
      <Stud x={24} y={17.5} />
      <Stud x={15} y={22} />
      <Stud x={33} y={22} />
      <Stud x={24} y={26.5} />
    </>
  );
}

function RoundPiece({
  height,
  stud = false,
}: {
  height: number;
  stud?: boolean;
}) {
  return (
    <>
      <path d={`M8 22v${height}a16 8 0 0 0 32 0V22`} fill={face.left} />
      <path
        d={`M24 ${30 + height}a16 8 0 0 0 16-8V22l-16 8Z`}
        fill={face.right}
        stroke="none"
      />
      <ellipse cx="24" cy="22" rx="16" ry="8" fill={face.top} />
      {stud && <Stud x={24} y={22} />}
    </>
  );
}

function LBrick() {
  return (
    <>
      <path d="m6 20 9 4.5v12L6 32Z" fill={face.left} />
      <path d="m15 24.5 9-4.5v12l-9 4.5Z" fill={face.right} />
      <path d="m24 20 9 4.5v12L24 32Z" fill={face.left} />
      <path d="m33 24.5 9-4.5v12l-9 4.5Z" fill={face.right} />
      <path d="m24 11 18 9-9 4.5-9-4.5-9 4.5L6 20Z" fill={face.top} />
      <Stud x={24} y={15.5} />
      <Stud x={15} y={20} />
      <Stud x={33} y={20} />
    </>
  );
}

function Slope({ curved = false }: { curved?: boolean }) {
  return (
    <>
      <path d="m6 25 18 9v4L6 29Z" fill={face.left} />
      <path
        d={curved ? "M42 20Q41 29 24 34v4l18-9Z" : "m42 20-18 14v4l18-9Z"}
        fill={face.right}
      />
      <path
        d={
          curved
            ? "m24 11 18 9Q41 29 24 34L6 25Q23 20 24 11Z"
            : "m24 11 18 9-18 14-18-9Z"
        }
        fill={face.top}
      />
    </>
  );
}

const FAMILY_SHAPES: Record<BrickFamily, ReactNode> = {
  bricks: (
    <SquarePiece height={12}>
      <FourStuds />
    </SquarePiece>
  ),
  "round-bricks": <RoundPiece height={12} stud />,
  "modified-bricks": <LBrick />,
  plates: (
    <SquarePiece height={4}>
      <FourStuds />
    </SquarePiece>
  ),
  "round-plates": <RoundPiece height={4} stud />,
  "modified-plates": (
    <SquarePiece height={4}>
      <Stud x={24} y={22} />
    </SquarePiece>
  ),
  tiles: <SquarePiece height={4} />,
  "round-tiles": <RoundPiece height={4} />,
  "modified-tiles": (
    <SquarePiece height={4}>
      <path
        d="m15 20 13 6.5m-9-8.5 13 6.5m-9-8.5 13 6.5"
        fill="none"
        stroke={face.edge}
        strokeWidth="2"
      />
    </SquarePiece>
  ),
  slopes: <Slope />,
  "curved-slopes": <Slope curved />,
};

export function BrickFamilyIcon({ family }: { family: BrickFamily }) {
  return (
    <svg
      className="brick-family-icon"
      width="28"
      height="28"
      viewBox="0 0 48 48"
      fill="none"
      stroke={face.edge}
      strokeWidth="0.9"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      {FAMILY_SHAPES[family]}
    </svg>
  );
}
