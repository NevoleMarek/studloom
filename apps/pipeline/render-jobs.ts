import { UsageError } from "./cli";
import { integer, readCsv } from "./csv";

export interface Job {
  part: string;
  color: number;
}

async function mappingFor(path: string | undefined) {
  if (path === undefined) {
    throw new UsageError("jobs CSV uses color_id; provide --colors-csv");
  }
  const mapping = new Map<number, number>();
  const { rows } = await readCsv(path);
  for (const row of rows) {
    const color = integer(row.id);
    const code = integer(row.ldraw_colorid) ?? integer(row.ldraw_color_id);
    if (color !== null && code !== null) {
      mapping.set(color, code);
    }
  }
  return mapping;
}

function columns(headers: string[]) {
  const part = ["part_id", "part_num"].find((field) => headers.includes(field));
  const ldraw = ["ldraw_color", "ldraw_color_id"].find((field) => headers.includes(field));
  if (part === undefined) {
    throw new UsageError("jobs CSV must include part_id or part_num");
  }
  if ((ldraw !== undefined) === headers.includes("color_id")) {
    throw new UsageError("jobs CSV must use exactly one of ldraw_color/ldraw_color_id or color_id");
  }
  return { part, ldraw };
}

function makeJob(raw: string | undefined, color: number | null | undefined): Job | null {
  const part = (raw ?? "").trim().replace(/\.dat$/iu, "");
  if (part.length === 0 || color === null || color === undefined) {
    return null;
  }
  if (part === "." || part === ".." || /[/\\\r\n]/u.test(part)) {
    throw new UsageError("Expected a part number without a path");
  }
  return { part, color };
}

function uniqueJobs(input: (Job | null)[]) {
  const jobs = new Map<string, Job>();
  const valid = input.filter((job) => job !== null);
  for (const job of valid) {
    jobs.set(`${job.part}|${job.color}`, job);
  }
  const duplicates = valid.length - jobs.size;
  if (duplicates > 0) {
    process.stderr.write(
      `Warning: skipped ${duplicates} duplicate (part_id, ldraw_color) row(s)\n`,
    );
  }
  if (jobs.size === 0) {
    throw new UsageError("No render jobs loaded from CSV (empty file or no valid rows).");
  }
  return [...jobs.values()];
}

export async function loadJobs(path: string, colorsPath?: string) {
  const { headers, rows } = await readCsv(path);
  const fields = columns(headers);
  const mapping = fields.ldraw === undefined ? await mappingFor(colorsPath) : null;
  return uniqueJobs(
    rows.map((row) => {
      const id = integer(row[fields.ldraw ?? "color_id"]);
      const code = mapping === null || id === null ? id : mapping.get(id);
      return makeJob(row[fields.part], code);
    }),
  );
}
