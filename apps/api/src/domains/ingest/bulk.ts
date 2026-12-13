import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import paths from "node:path";
import { pipeline } from "node:stream";
import { createGunzip } from "node:zlib";
import { parse } from "csv-parse";
import { z } from "zod";

export const snapshotFile = z.looseObject({ sha256: z.string() });
export const manifestSchema = z.looseObject({
  files: z.record(z.string(), snapshotFile).default({}),
});
export type Manifest = z.infer<typeof manifestSchema>;
export async function loadManifest(path?: string): Promise<Manifest> {
  return path === undefined ? { files: {} } : manifestSchema.parse(await Bun.file(path).json());
}
export type CsvRow = Record<string, string>;
export async function* csvRows(path: string) {
  const input = createReadStream(path);
  const parser = parse({
    bom: true,
    columns: true,
    relax_column_count_less: true,
    skip_empty_lines: true,
  });
  const streams = path.endsWith(".gz") ? [input, createGunzip(), parser] : [input, parser];
  pipeline(streams, () => {});
  // Csv-parse returns a dictionary of strings when columns is enabled and cast is disabled.
  const records: AsyncIterable<CsvRow> = parser;
  try {
    yield* records;
  } finally {
    parser.destroy();
    input.destroy();
  }
}
export function field(row: CsvRow, key: string) {
  const value = row[key];
  if (value === undefined) {
    throw new Error(`Missing CSV column ${key}`);
  }
  return value;
}
export function integer(value: string) {
  if (!/^[+-]?\d+$/u.test(value.trim()) || !Number.isSafeInteger(Number(value))) {
    throw new Error("Invalid CSV integer");
  }
  return Number(value);
}
export function transparent(row: CsvRow) {
  return ["true", "1", "t"].includes((row.is_trans ?? "").toLowerCase());
}
export async function checksum(path: string) {
  const hash = createHash("sha256");
  for await (const chunk of Bun.file(path).stream()) {
    hash.update(chunk);
  }
  return hash.digest("hex");
}
export async function sourceMetadata(path: string, manifest: Manifest) {
  const recorded = manifest.files[paths.basename(path)] ?? null;
  const digest = await checksum(path);
  if (recorded && digest !== recorded.sha256) {
    throw new Error(`Snapshot checksum mismatch: ${path}`);
  }
  return { sha256: digest, bytes: Bun.file(path).size, snapshot: recorded };
}
export async function findCsv(dir: string, name: string) {
  const compressed = paths.join(dir, `${name}.csv.gz`);
  if (await Bun.file(compressed).exists()) {
    return compressed;
  }
  const plain = paths.join(dir, `${name}.csv`);
  return (await Bun.file(plain).exists()) ? plain : undefined;
}
export async function requiredCsv(dir: string, name: string) {
  const path = await findCsv(dir, name);
  if (path === undefined) {
    throw new Error(`Missing snapshot CSV: ${name}`);
  }
  return path;
}
