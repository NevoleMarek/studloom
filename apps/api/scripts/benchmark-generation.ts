import { z } from "zod";
import { profile } from "bun:jsc";
import { type TileCatalogEntry, tileCatalogEntrySchema } from "@lego-art/shared";
import { AppError } from "@api/app/errors";
import { getCatalogEntries, getSupportedCatalogEntries } from "@api/domains/catalog/repository";
import { generateMosaic } from "@api/domains/generation";
import { createApp } from "@api/main";
import { type BenchmarkWorkload, medianDuration, readBaseline } from "./benchmark-baseline";
import { benchmarkJson } from "./benchmark-json";
import { type BenchmarkOptions, help, readOptions } from "./benchmark-options";

function sha256(data: string | Uint8Array) {
  return new Bun.CryptoHasher("sha256").update(data).digest("hex");
}
const collections = { solid: ["basic"], printed: ["printed"], mixed: ["basic", "printed"] };
async function loadEntries(options: BenchmarkOptions) {
  if (options["entries-json"] !== undefined) {
    return tileCatalogEntrySchema.array().parse(await Bun.file(options["entries-json"]).json());
  }
  return getSupportedCatalogEntries(new Set(), collections[options.palette], options.catalog);
}

interface Workload {
  baselineMedian: number | undefined;
  options: BenchmarkOptions;
  photo: Uint8Array<ArrayBuffer>;
  entries: TileCatalogEntry[];
}
const selectionBody = z.object({ id: z.string() });
const generatedBody = z.object({ placements: z.custom<unknown[]>(Array.isArray) });
async function jsonBody(response: Response) {
  if (!response.ok) {
    throw new Error(`Request failed (${response.status}): ${await response.text()}`);
  }
  const value: unknown = await response.json();
  return value;
}

function apiBenchmark({ options, entries, photo }: Workload) {
  const app = createApp({ version: "benchmark", log: () => {} });
  return async () => {
    const selection = await app.request("/v1/mosaics/selections", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        allowed: entries.map((entry) => `${entry.part_id}:${entry.color_id}`),
      }),
    });
    const { id } = selectionBody.parse(await jsonBody(selection));
    const query = new URLSearchParams({
      width: String(options.size),
      height: String(options.size),
      baseplate_size: options.size === 32 || options.size === 64 ? "32" : "48",
      selection_id: id,
    });
    if (options.cap !== undefined) {
      query.set("max_copies_per_part", String(options.cap));
    }
    const response = await app.request(`/v1/mosaics?${query.toString()}`, {
      method: "POST",
      body: photo,
    });
    return generatedBody.parse(await jsonBody(response)).placements;
  };
}
function generatorBenchmark({ options, entries, photo }: Workload) {
  return async () => {
    const { placements } = await generateMosaic(
      photo,
      { width: options.size, height: options.size, max_copies_per_part: options.cap },
      entries,
    );
    return placements;
  };
}
async function outcome(generate: () => Promise<unknown[]>) {
  try {
    const placements = await generate();
    return { placements: placements.length, signature: sha256(benchmarkJson(placements)) };
  } catch (error) {
    if (!(error instanceof AppError)) {
      throw error;
    }
    return { status: error.status, detail: error.detail };
  }
}
async function timedRun(
  run: number,
  generate: () => Promise<unknown[]>,
  options: BenchmarkOptions,
) {
  const started = performance.now();
  const result = await outcome(generate);
  const milliseconds = performance.now() - started;
  await Bun.write(
    Bun.stdout,
    `${JSON.stringify({ run, seconds: milliseconds / 1000, ...result })}\n`,
  );
  if (
    (options.baseline !== undefined || options["max-median-ms"] !== undefined) &&
    result.status !== undefined
  ) {
    throw new Error(`Run ${run} failed with status ${result.status}`);
  }
  const expected = options["expect-signature"];
  if (expected !== undefined && result.signature !== expected) {
    throw new Error(`Run ${run} did not produce expected placement signature ${expected}`);
  }
  return milliseconds;
}
async function timedRuns(work: Workload) {
  const generate = work.options.api ? apiBenchmark(work) : generatorBenchmark(work);
  const durations: number[] = [];
  for (let run = 0; run < work.options.runs; run += 1) {
    durations.push(await timedRun(run, generate, work.options));
  }
  const median = medianDuration(durations);
  const comparison =
    work.baselineMedian === undefined
      ? {}
      : {
          baseline_median_ms: work.baselineMedian,
          median_change_ms: median - work.baselineMedian,
        };
  await Bun.write(Bun.stdout, `${JSON.stringify({ median_ms: median, ...comparison })}\n`);
  const budget = work.options["max-median-ms"];
  if (budget !== undefined && median > budget) {
    throw new Error(`Median ${median.toFixed(1)} ms exceeded ${budget} ms`);
  }
}
function workloadHeader(
  { options, entries, photo }: Omit<Workload, "baselineMedian">,
  serialized: string,
): BenchmarkWorkload {
  const paletteHash = sha256(serialized);
  let apiPaletteHash = options.api ? paletteHash : null;
  if (options.api && options["entries-json"] !== undefined) {
    const keys = new Set(entries.map((entry) => `${entry.part_id}:${entry.color_id}`));
    apiPaletteHash = sha256(benchmarkJson(getCatalogEntries(keys, options.catalog)));
  }
  return {
    report_version: 1,
    entries: entries.length,
    palette_sha256: paletteHash,
    api_palette_sha256: apiPaletteHash,
    image_sha256: sha256(photo),
    size: options.size,
    cap: options.cap ?? null,
    runs: options.runs,
    api: options.api,
    profiled: options.profile !== undefined,
    bun_revision: Bun.revision,
    platform: process.platform,
    arch: process.arch,
  };
}
async function setup(options: BenchmarkOptions): Promise<Workload> {
  // The PNG preserves fixture() from apps/api/scripts/benchmark_generation.py at 22c64f2.
  const photo = await Bun.file(
    options.image ?? new URL("generation-fixture.png", import.meta.url),
  ).bytes();
  const started = performance.now();
  const entries = await loadEntries(options);
  const serialized = benchmarkJson(entries);
  const workload = {
    setupSeconds: (performance.now() - started) / 1000,
    header: workloadHeader({ options, entries, photo }, serialized),
  };
  const baselineMedian =
    options.baseline === undefined
      ? undefined
      : readBaseline(
          await Bun.file(options.baseline).text(),
          workload.header,
          options["expect-signature"],
        );
  if (options["export-entries"] !== undefined) {
    await Bun.write(options["export-entries"], serialized);
  }
  await Bun.write(
    Bun.stdout,
    `${JSON.stringify({ palette_setup_seconds: workload.setupSeconds, ...workload.header })}\n`,
  );
  return { options, entries, photo, baselineMedian };
}
async function profileRuns(work: Workload, path: string) {
  const result = await profile(timedRuns, 1000, work);
  await Bun.write(path, JSON.stringify(result.stackTraces));
  await Bun.write(Bun.stdout, `${result.functions}\n`);
}
async function main() {
  const options = readOptions();
  if (options === null) {
    await Bun.write(Bun.stdout, `${help}\n`);
    return;
  }
  Bun.env.LEGO_ART_CATALOG_DB = options.catalog;
  const work = await setup(options);
  if (options.profile === undefined) {
    await timedRuns(work);
    return;
  }
  await profileRuns(work, options.profile);
}

await main();
