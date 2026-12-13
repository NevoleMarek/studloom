import { z } from "zod";

export interface BenchmarkWorkload {
  report_version: 1;
  palette_sha256: string;
  api_palette_sha256: string | null;
  image_sha256: string;
  entries: number;
  size: number;
  cap: number | null;
  runs: number;
  api: boolean;
  profiled: boolean;
  bun_revision: string;
  platform: string;
  arch: string;
}

export function medianDuration(durations: number[]) {
  const sorted = durations.toSorted((left, right) => left - right);
  const mid = (sorted.length - 1) / 2;
  const middle = sorted.slice(Math.floor(mid), Math.ceil(mid) + 1);
  return middle.reduce((mean, value) => mean + value / middle.length, 0);
}

const runRow = z.strictObject({
  run: z.int().nonnegative(),
  seconds: z.number().positive(),
  placements: z.int().positive(),
  signature: z.string().regex(/^[a-f0-9]{64}$/u),
});

const medianRow = z.strictObject({ median_ms: z.number().positive() });
const summaryRow = z.union([
  medianRow,
  medianRow.extend({ baseline_median_ms: z.number().positive(), median_change_ms: z.number() }),
]);

function closeEnough(actual: number, expected: number, scale = Math.abs(expected)) {
  return Math.abs(actual - expected) <= Number.EPSILON * scale * 4;
}

function parsed(line: string | undefined): unknown {
  return JSON.parse(line ?? "");
}

function checkHeader(line: string | undefined, workload: BenchmarkWorkload) {
  const header = z.record(z.string(), z.unknown()).parse(parsed(line));
  z.number().nonnegative().parse(header.palette_setup_seconds);
  for (const [field, expected] of Object.entries(workload)) {
    if (header[field] !== expected) {
      throw new Error(`Baseline workload differs or is missing field: ${field}`);
    }
  }
}

function checkSummary(line: string | undefined, median: number) {
  const summary = summaryRow.parse(parsed(line));
  if (!closeEnough(summary.median_ms, median)) {
    throw new Error("Baseline median does not match its timed runs");
  }
  if (
    "baseline_median_ms" in summary &&
    !closeEnough(
      summary.median_change_ms,
      summary.median_ms - summary.baseline_median_ms,
      Math.max(summary.median_ms, summary.baseline_median_ms),
    )
  ) {
    throw new Error("Invalid baseline comparison summary");
  }
}

export function readBaseline(
  report: string,
  workload: BenchmarkWorkload,
  expectedSignature?: string,
) {
  const lines = report.trimEnd().split("\n");
  if (lines.length !== workload.runs + 2) {
    throw new Error(`Baseline must contain one header, ${workload.runs} runs and one summary.`);
  }
  checkHeader(lines[0], workload);
  const durations = lines.slice(1, -1).map((line, index) => {
    const row = runRow.parse(parsed(line));
    const duration = row.seconds * 1000;
    if (row.run !== index || !Number.isFinite(duration) || row.placements > workload.size ** 2) {
      throw new Error(`Invalid baseline measurement for run ${index}`);
    }
    if (expectedSignature !== undefined && expectedSignature !== row.signature) {
      throw new Error(`Baseline run ${index} did not produce the expected placement signature`);
    }
    return duration;
  });
  const median = medianDuration(durations);
  checkSummary(lines.at(-1), median);
  return median;
}
