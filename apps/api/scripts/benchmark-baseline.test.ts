import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";
import { type Fixture, workspace } from "@api/domains/ingest/fixture.test-support";
import { buildCatalog } from "@api/domains/ingest/ingest";
import { type BenchmarkWorkload, readBaseline } from "./benchmark-baseline";

const workload: BenchmarkWorkload = {
  report_version: 1,
  entries: 4,
  palette_sha256: "1".repeat(64),
  api_palette_sha256: null,
  image_sha256: "2".repeat(64),
  size: 32,
  cap: null,
  runs: 2,
  api: false,
  profiled: false,
  bun_revision: Bun.revision,
  platform: process.platform,
  arch: process.arch,
};
const header = { palette_setup_seconds: 0.1, ...workload };
const first = { run: 0, seconds: 0.025, placements: 1024, signature: "3".repeat(64) };
const second = { ...first, run: 1, seconds: 0.005 };
const summary = { median_ms: 15 };

function lines(...records: unknown[]) {
  return records.map((row) => JSON.stringify(row)).join("\n");
}

test.each([
  ["a missing run", lines(header, first, summary)],
  ["a duplicate run number", lines(header, first, first, summary)],
  ["a failed run", lines(header, first, { run: 1, seconds: 0.005, status: 422 }, summary)],
  ["an invalid duration", lines(header, first, { ...second, seconds: -0.005 }, summary)],
  ["a forged median", lines(header, first, second, { median_ms: 25 })],
  ["malformed JSONL", `${lines(header, first, second)}\n{broken}`],
])("timing comparisons reject %s", (_scenario, input) => {
  expect(() => readBaseline(input, workload)).toThrow();
});

test.each([
  ["palette_sha256", "9".repeat(64)],
  ["api_palette_sha256", "9".repeat(64)],
  ["image_sha256", "9".repeat(64)],
  ["cap", 2],
  ["api", true],
  ["runs", 1],
  ["bun_revision", "different"],
  ["platform", "different"],
  ["arch", "different"],
  ["report_version", undefined],
] as const)("timing comparisons reject incompatible %s", (key, value) => {
  expect(() =>
    readBaseline(lines({ ...header, [key]: value }, first, second, summary), workload),
  ).toThrow(key);
});

test("a requested signature must also match each baseline run", () => {
  const report = lines(header, first, { ...second, signature: "4".repeat(64) }, summary);
  expect(readBaseline(report, workload)).toBe(15);
  expect(() => readBaseline(report, workload, first.signature)).toThrow("Baseline run 1");
});

async function benchmark(...args: string[]) {
  const proc = Bun.spawn([process.execPath, "scripts/benchmark-generation.ts", ...args], {
    cwd: path.join(import.meta.dir, ".."),
    stdout: "pipe",
    stderr: "pipe",
  });
  const [code, stdout, stderr] = await Promise.all([
    proc.exited,
    proc.stdout.text(),
    proc.stderr.text(),
  ]);
  return { code, stdout, stderr };
}

const frozenArgs = ["--entries-json", "scripts/benchmark-palette.json", "--runs", "2"];

function rows(report: string) {
  return report
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as unknown);
}

function measuredMedian(report: string) {
  const pair = z
    .tuple([z.object({ seconds: z.number() }), z.object({ seconds: z.number() })])
    .parse(rows(report).slice(1, -1));
  return (pair[0].seconds + pair[1].seconds) * 500;
}

async function checkComparison(baseline: string, file: string) {
  const compared = await benchmark(...frozenArgs, "--baseline", file);
  expect(compared.code, compared.stderr).toBe(0);
  const result = z
    .object({
      median_ms: z.number(),
      baseline_median_ms: z.number(),
      median_change_ms: z.number(),
    })
    .parse(rows(compared.stdout).at(-1));
  expect(result.baseline_median_ms).toBeCloseTo(measuredMedian(baseline), 8);
  expect(result.median_ms).toBeCloseTo(measuredMedian(compared.stdout), 8);
  expect(result.median_change_ms).toBeCloseTo(result.median_ms - result.baseline_median_ms, 8);
}

async function checkDifferentGrid(file: string) {
  const mismatch = await benchmark(...frozenArgs, "--size", "48", "--baseline", file);
  expect(mismatch.stderr).toContain("Baseline workload differs or is missing field: size");
  expect(mismatch.code).not.toBe(0);
}

test("the CLI compares completed runs and refuses a different grid", async () => {
  const temp = await mkdtemp(path.join(tmpdir(), "studloom-benchmark-"));
  const file = path.join(temp, "baseline.jsonl");
  try {
    const baseline = await benchmark(...frozenArgs);
    expect(baseline.code, baseline.stderr).toBe(0);
    await Bun.write(file, baseline.stdout);
    await checkComparison(baseline.stdout, file);
    await checkDifferentGrid(file);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}, 30_000);

// A second batch puts lexically sorted selection keys in a different order from the numeric catalog sort.
async function buildManyColorCatalog(fixture: Fixture) {
  const ids = Array.from({ length: 401 }, (unused, id) => id);
  await buildCatalog({
    ...fixture.options,
    ldrawDir: fixture.library,
    partsCsv: await fixture.write("parts", "part_num,name,part_cat_id\n3005,Brick 1 x 1,1\n"),
    colorsCsv: await fixture.write(
      "colors",
      ["id,name,rgb,is_trans", ...ids.map((id) => `${id},Color ${id},FFFFFF,0`)].join("\n"),
    ),
    elementsCsv: await fixture.write(
      "elements",
      [
        "element_id,part_num,color_id,design_id",
        ...ids.map((id) => `${1000 + id},3005,${id},3005`),
      ].join("\n"),
    ),
  });
}

test("the API compares a frozen export against its live catalog baseline", async () => {
  await using fixture = await workspace();
  await buildManyColorCatalog(fixture);
  const args = [
    "--api",
    "--catalog",
    fixture.options.outputDb,
    "--runs",
    "1",
    "--palette",
    "solid",
  ];
  const frozen = path.join(fixture.dir, "frozen.json");
  const baseline = path.join(fixture.dir, "api.jsonl");
  const live = await benchmark(...args, "--export-entries", frozen);
  expect(live.code, live.stderr).toBe(0);
  await Bun.write(baseline, live.stdout);
  const replay = await benchmark(...args, "--entries-json", frozen, "--baseline", baseline);
  expect(replay.code, replay.stderr).toBe(0);
}, 30_000);
