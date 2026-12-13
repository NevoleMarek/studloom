// Preserve the original Python benchmark's json.dumps(sort_keys=True) hashes, including
// ASCII escaping, spaces, and whole-valued floats in Pydantic's physical dimensions.
const floatFields = new Set([
  "height_ldu",
  "low_height_ldu",
  "geometry_bbox_ldu",
  "geometry_bounds_ldu",
  "outline",
  "holes",
  "studs",
]);

function escaped(text: string) {
  // Escape UTF-16 code units separately, matching ensure_ascii for surrogate pairs.
  return JSON.stringify(text).replaceAll(/[^ -~]/gu, (character) =>
    character
      .split("")
      .map((unit) => `\\u${(unit.codePointAt(0) ?? 0).toString(16).padStart(4, "0")}`)
      .join(""),
  );
}

function floatText(value: number) {
  if (Object.is(value, -0)) {
    return "-0.0";
  }
  const absolute = Math.abs(value);
  if (absolute >= 1e16 || (absolute > 0 && absolute < 1e-4)) {
    const [mantissa, exponent] = value.toExponential().split("e");
    const power = Number(exponent);
    return `${mantissa}e${power < 0 ? "-" : "+"}${String(Math.abs(power)).padStart(2, "0")}`;
  }
  return Number.isInteger(value) ? `${value}.0` : String(value);
}

export function benchmarkJson(value: unknown, field = ""): string {
  if (Array.isArray(value)) {
    return `[${value.map((item: unknown) => benchmarkJson(item, field)).join(", ")}]`;
  }
  if (typeof value === "object" && value !== null) {
    const fields = Object.entries(value).toSorted(([left], [right]) =>
      left < right ? -1 : Number(left > right),
    );
    return `{${fields.map(([name, item]) => `${escaped(name)}: ${benchmarkJson(item, name)}`).join(", ")}}`;
  }
  if (typeof value === "number" && floatFields.has(field)) {
    return floatText(value);
  }
  return typeof value === "string" ? escaped(value) : JSON.stringify(value);
}
