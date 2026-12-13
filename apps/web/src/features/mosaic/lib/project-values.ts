export const MAX_SIDE = 144;
export const MAX_SELECTION = 100_000;
export const RGB = /^[a-f0-9]{6}$/i;
export const families = [
  "bricks",
  "round-bricks",
  "modified-bricks",
  "plates",
  "round-plates",
  "modified-plates",
  "tiles",
  "round-tiles",
  "modified-tiles",
  "slopes",
  "curved-slopes",
] as const;
export const strategies = [
  "balanced",
  "fewer_pieces",
  "fewer_1x1_tiles",
] as const;

export function check(
  condition: unknown,
  description = "Invalid mosaic project.",
): asserts condition {
  if (!condition) throw new Error(description);
}
export function record(value: unknown): Record<string, unknown> {
  check(value !== null && typeof value === "object" && !Array.isArray(value));
  return value as Record<string, unknown>;
}
export function string(value: unknown, limit = 4096, pattern?: RegExp) {
  check(
    typeof value === "string" &&
      value.length <= limit &&
      (!pattern || pattern.test(value)),
  );
  return value;
}
export function number(value: unknown, min: number, max: number) {
  check(
    typeof value === "number" &&
      Number.isFinite(value) &&
      value >= min &&
      value <= max,
  );
  return value;
}
export function int(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const result = number(value, min, max);
  check(Number.isSafeInteger(result));
  return result;
}
export function boolean(value: unknown) {
  check(typeof value === "boolean");
  return value;
}
export function choice<T extends string | number>(
  value: unknown,
  options: readonly T[],
): T {
  check(options.includes(value as T));
  return value as T;
}
export function list<T>(
  value: unknown,
  max: number,
  parse: (item: unknown) => T,
): T[] {
  check(Array.isArray(value) && value.length <= max);
  return value.map((item) => parse(item));
}
export function nullable<T>(value: unknown, parse: (item: unknown) => T) {
  return value == null ? null : parse(value);
}
export function pair(
  value: unknown,
  parse: (item: unknown) => number,
): [number, number] {
  check(Array.isArray(value) && value.length === 2);
  return [parse(value[0]), parse(value[1])];
}
