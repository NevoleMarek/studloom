// Run from apps/web with Bun. Optional arguments are .legoart projects or API mosaic JSON.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";

const web = process.cwd();
const requireWeb = createRequire(path.join(web, "package.json"));
const { PDFDocument } = requireWeb("pdf-lib");
const fontkit = requireWeb("@pdf-lib/fontkit");
const load = (name) =>
  import(
    pathToFileURL(
      path.join(web, "src/features/mosaic/components", name + ".ts"),
    )
  );
const { planBuildGuideBook } = await load("build-guide-plan");
const { inventoryPages } = await load("build-guide-graphics");

function grid(name, width, height, colorAt, bandSpan = 0) {
  const placements = Array.from({ length: width * height }, (_, index) => {
    const x = index % width,
      y = Math.floor(index / width);
    return {
      id: String(index),
      p: "3070b",
      c: colorAt(x, y),
      x,
      y,
      width: 1,
      height: 1,
      z: 0,
      rotation: 0,
      height_ldu: 8,
      top_connection: "flat",
    };
  });
  return {
    name,
    bandSpan,
    mosaic: {
      width,
      height,
      baseplate_size: width === 144 ? 48 : 32,
      placements,
      piece_count: placements.length,
      catalog_entries: [],
      cells: placements.map(({ id, p, c }) => ({ placement_id: id, p, c })),
    },
  };
}

const pair = (p) => p.p + ":" + p.c;
const uniquePairs = (pieces) => new Set(pieces.map(pair));
async function fixedPageCount({ mosaic, photo, extras = [] }) {
  const pairs = uniquePairs(mosaic.placements);
  const inventory = inventoryPages("Parts", [...pairs]).length;
  const extraPages = inventoryPages("Extra pieces", extras).length;
  const sources = new Map();
  const key = (entry) => entry.part_id + ":" + entry.color_id;
  const catalog = new Map(
    (mosaic.catalog_entries ?? []).map((entry) => [key(entry), entry]),
  );
  for (const { entry } of extras) {
    if (pairs.has(key(entry))) continue;
    pairs.add(key(entry));
    catalog.set(key(entry), entry);
  }
  for (const [id, entry] of catalog) {
    if (!pairs.has(id)) continue;
    for (const s of entry.artwork?.sources ?? [])
      sources.set(s.sha256, [s.path, s.author, s.license].join(" - "));
  }
  // Mirror the exporter's artwork acknowledgments, including wrapped lines.
  let credits = 0;
  if (sources.size) {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const font = await pdf.embedFont(
      await readFile(path.join(web, "public/fonts/LiberationSans-Regular.ttf")),
      { subset: true },
    );
    const mm = (n) => (n * 72) / 25.4;
    let y = mm(145);
    credits = 1;
    for (const source of sources.values()) {
      let line = "";
      for (const word of source.split(" ")) {
        if (font.widthOfTextAtSize(line + " " + word, 8.18) > mm(250)) {
          line = word;
          y -= 13;
        } else line += (line ? " " : "") + word;
        if (y < mm(25)) {
          credits++;
          y = mm(160);
        }
      }
      y -= 22;
    }
  }
  return {
    covers: 2,
    inventory,
    extras: extraPages,
    photo: Number(!!photo),
    credits,
  };
}

// A crossing forces a window spanning its home and far plates. Junction pieces
// get an exclusive four-plate window. Other windows cover at most two plates.
function windowBound(pieces, size) {
  const plates = new Set();
  const seams = new Set();
  const forcedPlates = new Set();
  for (const p of pieces) {
    const home = Math.floor(p.x / size) + "," + Math.floor(p.y / size);
    const far =
      Math.floor((p.x + p.width - 1) / size) +
      "," +
      Math.floor((p.y + p.height - 1) / size);
    plates.add(home);
    plates.add(far);
    if (home !== far) {
      seams.add(home + "/" + far);
      forcedPlates.add(home);
      forcedPlates.add(far);
    }
  }
  return seams.size + Math.ceil((plates.size - forcedPlates.size) / 2);
}

// Independently traverse stud ownership, without assuming planner piece order.
function connectivity(mosaic, steps) {
  const seen = new Set();
  let splitSteps = 0,
    detachedSteps = 0,
    unsupportedSeeds = 0;
  const neighbors = new Map(mosaic.placements.map((p) => [p.id, new Set()]));
  const connect = (i, j) => {
    const a = mosaic.cells[i].placement_id,
      b = mosaic.cells[j].placement_id;
    if (a !== b) {
      neighbors.get(a).add(b);
      neighbors.get(b).add(a);
    }
  };
  for (let i = 0; i < mosaic.cells.length; i++) {
    if (i % mosaic.width) connect(i, i - 1);
    if (i >= mosaic.width) connect(i, i - mosaic.width);
  }
  for (const { pieces } of steps) {
    const ids = new Set(pieces.map((p) => p.id));
    const touchesSeen = (id) => [...neighbors.get(id)].some((n) => seen.has(n));
    if (seen.size && !touchesSeen(pieces[0].id)) unsupportedSeeds++;
    if (seen.size && !pieces.some((p) => touchesSeen(p.id))) detachedSteps++;
    const queue = [pieces[0].id];
    ids.delete(queue[0]);
    for (let i = 0; i < queue.length; ++i)
      for (const n of neighbors.get(queue[i])) if (ids.delete(n)) queue.push(n);
    if (ids.size) splitSteps++;
    for (const p of pieces) {
      if (seen.has(p.id)) throw new Error("Repeated piece " + p.id);
      seen.add(p.id);
    }
  }
  if (seen.size !== mosaic.placements.length)
    throw new Error("Missing placements");
  return { splitSteps, detachedSteps, unsupportedSeeds };
}

const colors = [0, 1, 2, 4, 14, 15, 71];
const cases = [
  grid("repeated-32", 32, 32, () => 15),
  grid("vertical-pair", 32, 64, () => 15),
  grid("seven-stripes", 32, 32, (x) => colors[x % 7], 32),
  grid("seven-diagonals", 32, 32, (x, y) => colors[(x + y) % 7], 63),
  grid("nine-plates", 144, 144, () => 15),
];
const args = process.argv.slice(2);
const topLeft = args.includes("--top-left");
for (const file of args.filter((value) => value !== "--top-left")) {
  const data = JSON.parse(await readFile(file, "utf8"));
  cases.push({
    name: path.basename(file),
    mosaic: data.settings?.mosaic ?? data,
    photo: data.photo,
    savedStart: data.settings?.guideStart,
    extras: data.settings?.extras,
  });
}
for (const item of cases) {
  const { name, mosaic } = item;
  const start = (!topLeft && item.savedStart) || { x: 0, y: 0 };
  const fixed = await fixedPageCount(item);
  const types = uniquePairs(mosaic.placements).size;
  const base = { name, start, pieces: mosaic.placements.length, types };
  const times = [];
  let book;
  try {
    for (let run = 0; run < 5; run++) {
      const t = performance.now();
      book = await planBuildGuideBook(mosaic, start, {
        yieldControl: async () => {},
      });
      times.push(performance.now() - t);
    }
  } catch (error) {
    if (
      !String(error.message).includes("three or more baseplates along one axis")
    )
      throw error;
    console.log(JSON.stringify({ ...base, unsupported: error.message }));
    continue;
  }
  const medianMs = Math.round(times.sort((a, b) => a - b)[2]);
  const { steps, windows } = book;
  if (
    steps[0]?.pieces[0]?.id !==
    mosaic.cells[start.y * mosaic.width + start.x].placement_id
  )
    throw new Error("Wrong starting placement");
  const windowById = new Map(windows.map((w) => [w.id, w.region]));
  for (const step of steps) {
    if (!step.pieces.length || uniquePairs(step.pieces).size > 6)
      throw new Error("Invalid tray");
    const r = windowById.get(step.windowId);
    for (const p of step.pieces) {
      if (
        p.x < r.x ||
        p.y < r.y ||
        p.x + p.width > r.x + r.width ||
        p.y + p.height > r.y + r.height
      )
        throw new Error("Placement outside its window: " + p.id);
    }
  }
  const previews = windows.length > 1 ? windows.length : 0;
  const fixedPages = Object.values(fixed).reduce((a, b) => a + b, 0);
  const plateSize = mosaic.baseplate_size ?? 32;
  const minWindows = windowBound(mosaic.placements, plateSize);
  const byType = Map.groupBy(mosaic.placements, pair);
  const requiredTypeAppearances = [...byType.values()].reduce(
    (total, pieces) => total + windowBound(pieces, plateSize),
    0,
  );
  const minSteps = Math.max(
    minWindows,
    Math.ceil(requiredTypeAppearances / 6),
    Math.ceil((item.bandSpan ?? 0) / 6),
  );
  console.log(
    JSON.stringify({
      ...base,
      medianMs,
      ...fixed,
      previews,
      steps: steps.length,
      pages: fixedPages + previews + steps.length,
      minPages: fixedPages + (minWindows > 1 ? minWindows : 0) + minSteps,
      ...connectivity(mosaic, steps),
    }),
  );
}
