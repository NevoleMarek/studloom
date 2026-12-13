import palette from "./data/ldraw_palette.json";

function channels(hex: string) {
  return [0, 2, 4].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16));
}

function entries(rows: (string | number)[][]) {
  return rows.map(([code, hex]) => ({ code: Number(code), channels: channels(String(hex)) }));
}

const solid = entries(palette.solid);
const transparent = entries(palette.transparent);

export function nearestColor(raw: string, transparency: string | undefined) {
  const hex = raw.trim().replaceAll("#", "").toUpperCase();
  if (!/^[\dA-F]{6}$/u.test(hex)) {
    return null;
  }
  if (hex === "05131D") {
    return 0;
  }
  const rgb = channels(hex);
  const colors = ["1", "true", "t", "yes"].includes(transparency?.trim().toLowerCase() ?? "")
    ? transparent
    : solid;
  return closest(rgb, colors);
}

function closest(rgb: number[], colors: typeof solid) {
  let best: number | null = null;
  let distance = Infinity;
  for (const entry of colors) {
    const candidate = entry.channels.reduce(
      (sum, channel, index) => sum + (channel - (rgb[index] ?? 0)) ** 2,
      0,
    );
    if (candidate < distance) {
      distance = candidate;
      best = entry.code;
    }
  }
  return best;
}
