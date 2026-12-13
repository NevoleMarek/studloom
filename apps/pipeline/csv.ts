import { parse } from "csv-parse/sync";

export async function readCsv(path: string) {
  const headers: string[] = [];
  const rows = parse<Record<string, string>>(await Bun.file(path).text(), {
    bom: true,
    columns(fields: string[]) {
      headers.push(...fields.map((field) => field.trim().toLowerCase().replaceAll(" ", "_")));
      return headers;
    },
    skip_empty_lines: true,
    relax_column_count: true,
  });
  return { headers, rows };
}

export function integer(raw: string | undefined) {
  if (raw === undefined || !/^[+-]?\d+$/u.test(raw.trim())) {
    return null;
  }
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : null;
}
