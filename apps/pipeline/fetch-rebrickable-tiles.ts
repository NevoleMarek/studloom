import { withConnection } from "./parquet";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import paths from "node:path";
import { parseArgs } from "node:util";
import { required, runCommand, writeOutput } from "./cli";
import { integer, readCsv } from "./csv";
import { nearestColor } from "./palette";

const names = ["part_categories", "parts", "colors", "elements"];
const defaultBase = "https://cdn.rebrickable.com/media/downloads/";

async function download(
  name: string,
  options: { base: string; directory: string; keepRaw: string | undefined },
) {
  const url = `${options.base.replace(/\/+$/u, "")}/${name}.csv.gz`;
  process.stderr.write(`Fetching ${url} ...\n`);
  const response = await fetch(url, {
    headers: { "User-Agent": "Studloom" },
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok || !response.body) {
    throw new Error(`Download failed: ${url} (${response.status})`);
  }
  const path = paths.join(options.directory, `${name}.csv`);
  const decompressed = response.body.pipeThrough(new DecompressionStream("gzip"));
  await Bun.write(path, new Response(decompressed));
  if (options.keepRaw !== undefined) {
    await copyFile(path, paths.join(options.keepRaw, `${name}.csv`));
  }
}

async function readColors(directory: string) {
  const { headers, rows } = await readCsv(paths.join(directory, "colors.csv"));
  const infer = !headers.includes("ldraw_colorid") && !headers.includes("ldraw_color_id");
  if (infer) {
    process.stderr.write(
      "No LDraw_ColorID column. Inferring LDraw codes from RGB and transparency.\n",
    );
  }
  return rows.map((row) => {
    const rgb = (row.rgb ?? "").replaceAll("#", "").toUpperCase();
    return {
      color_id: integer(row.id),
      color_name: row.name === "" ? null : (row.name ?? null),
      rgb,
      ldraw_color_id: infer
        ? nearestColor(rgb, row.is_trans)
        : integer(row.ldraw_colorid ?? row.ldraw_color_id),
    };
  });
}

async function consolidate(directory: string, output: string) {
  return withConnection(async (connection) => {
    const result = await connection.runAndReadAll(
      `
      COPY (
        WITH colors AS (
          SELECT unnest(from_json($1, '[{"color_id":"BIGINT","color_name":"VARCHAR","rgb":"VARCHAR","ldraw_color_id":"BIGINT"}]'), recursive := true)
        ), tile_categories AS (
          SELECT try_cast(id AS BIGINT) AS id FROM read_csv($2, all_varchar=true, header=true)
          WHERE contains(lower(name), 'tile')
        )
        SELECT parts.part_num AS part_id, colors.color_id, elements.element_id, parts.name AS part_name,
               colors.color_name, colors.rgb, colors.ldraw_color_id
        FROM read_csv($3, all_varchar=true, header=true) WITH ORDINALITY AS elements
        JOIN read_csv($4, all_varchar=true, header=true) AS parts USING (part_num)
        JOIN colors ON try_cast(elements.color_id AS BIGINT) = colors.color_id
        WHERE try_cast(parts.part_cat_id AS BIGINT) IN (SELECT id FROM tile_categories)
        ORDER BY elements.ordinality
      ) TO $5 (FORMAT PARQUET, COMPRESSION ZSTD)
    `,
      [
        JSON.stringify(await readColors(directory)),
        paths.join(directory, "part_categories.csv"),
        paths.join(directory, "elements.csv"),
        paths.join(directory, "parts.csv"),
        output,
      ],
    );
    return result.getRows()[0]?.[0];
  });
}

export async function fetchTiles(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      output: { type: "string", short: "o" },
      "base-url": { type: "string", default: defaultBase },
      "skip-existing": { type: "boolean" },
      force: { type: "boolean" },
      "keep-raw": { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help === true) {
    process.stdout.write(
      "fetch-rebrickable-tiles -o FILE [--base-url URL] [--keep-raw DIR] [--skip-existing] [--force]\n",
    );
    return;
  }
  const output = required(values.output, "output");
  if (
    values["skip-existing"] === true &&
    values.force !== true &&
    (await Bun.file(output).exists())
  ) {
    process.stderr.write(`Skip fetch: ${output} already exists\n`);
    return;
  }
  await fetchSnapshot(output, values["base-url"], values["keep-raw"]);
}

async function fetchSnapshot(output: string, base: string, keepRaw?: string) {
  const directory = await mkdtemp(paths.join(tmpdir(), "tile-fetch-"));
  try {
    if (keepRaw !== undefined) {
      await mkdir(keepRaw, { recursive: true });
    }
    // Settle all transfers before cleanup, even when one fails.
    await downloadAll(directory, base, keepRaw);
    await writeOutput(output, async (path) => {
      const count = await consolidate(directory, path);
      process.stderr.write(`Wrote ${String(count)} rows to ${output}\n`);
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function downloadAll(directory: string, base: string, keepRaw?: string) {
  const transfers = await Promise.allSettled(
    names.map(async (name) => download(name, { base, directory, keepRaw })),
  );
  for (const transfer of transfers) {
    if (transfer.status === "rejected") {
      throw transfer.reason;
    }
  }
}

if (import.meta.main) {
  void runCommand(async () => fetchTiles(Bun.argv.slice(2)));
}
