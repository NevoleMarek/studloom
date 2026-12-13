export type Point = [number, number, number];
export type Bounds = [Point, Point];
export type Matrix = number[];
export interface Pose {
  matrix: Matrix;
  offset: Point;
  color: string;
}
const axes = [0, 1, 2] as const;
export const identity: Pose = {
  matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  offset: [0, 0, 0],
  color: "16",
};

export function transform(point: number[], pose: Pose): Point {
  const row = (index: number) =>
    axes.reduce<number>(
      (sum, col) => sum + (pose.matrix[index * 3 + col] ?? Number.NaN) * (point[col] ?? Number.NaN),
      pose.offset[index] ?? 0,
    );
  return [row(0), row(1), row(2)];
}
export function childPose(tokens: string[], parent: Pose): Pose {
  const local = tokens.slice(5, 14).map(Number);
  const matrix = axes.flatMap((row) =>
    axes.map((col) =>
      axes.reduce<number>(
        (sum, index) =>
          sum +
          (parent.matrix[row * 3 + index] ?? Number.NaN) * (local[index * 3 + col] ?? Number.NaN),
        0,
      ),
    ),
  );
  return {
    matrix,
    offset: transform(tokens.slice(2, 5).map(Number), parent),
    color: tokens[1] === "16" ? parent.color : (tokens[1] ?? ""),
  };
}
