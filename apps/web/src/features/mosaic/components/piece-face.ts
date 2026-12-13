import type { MosaicPlacement, TileCatalogEntry } from "../lib/mosaic-types";

type Point = [number, number];

function contour(points: Point[]) {
  return points.length
    ? `M${points.map(([x, y]) => `${x},${y}`).join("L")}Z`
    : "";
}

export function pieceFace(
  width: number,
  height: number,
  rotation: MosaicPlacement["rotation"],
  entry: TileCatalogEntry | undefined,
  topConnection: "flat" | "stud" | null | undefined,
  profile = entry?.shape_profile,
) {
  const quarterTurn = rotation === 90 || rotation === 270;
  const canonicalWidth = quarterTurn ? height : width;
  const canonicalHeight = quarterTurn ? width : height;
  const outline: Point[] = profile?.outline ?? [
    [0, 0],
    [canonicalWidth, 0],
    [canonicalWidth, canonicalHeight],
    [0, canonicalHeight],
  ];
  const holes = profile?.holes ?? [];
  const face = [outline, ...holes].map(contour).join("");
  const studs: Point[] =
    profile?.studs ??
    (topConnection === "stud"
      ? Array.from({ length: canonicalWidth * canonicalHeight }, (_, i) => [
          (i % canonicalWidth) + 0.5,
          Math.floor(i / canonicalWidth) + 0.5,
        ])
      : []);
  const color = /^[\da-f]{6}$/i.test(entry?.rgb ?? "")
    ? `#${entry!.rgb}`
    : "#a1a1aa";
  const surface = profile?.surface ?? "flat";
  const plateau = studs.length
    ? Math.min(...studs.map(([, y]) => y)) - 0.5
    : canonicalHeight;

  return {
    canonicalWidth,
    canonicalHeight,
    face,
    studs,
    color,
    surface,
    plateau,
  };
}
