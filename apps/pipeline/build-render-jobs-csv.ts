import { withConnection } from "./parquet";
import { parseArgs } from "node:util";
import { required, runCommand, writeOutput } from "./cli";

export async function buildJobs(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      "from-parquet": { type: "string" },
      output: { type: "string", short: "o" },
      "include-metadata": { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help === true) {
    process.stdout.write(
      "build-render-jobs-csv --from-parquet FILE -o FILE [--include-metadata]\n",
    );
    return;
  }
  const input = required(values["from-parquet"], "from-parquet");
  const output = required(values.output, "output");
  return withConnection(async (connection) => {
    const exists = await connection.runAndReadAll("SELECT 1 FROM read_parquet(?) LIMIT 1", [input]);
    if (exists.getRows().length === 0) {
      throw new Error("Input Parquet is empty");
    }
    const metadata = values["include-metadata"] === true ? ", color_id, element_id" : "";
    await writeOutput(output, async (path) => {
      const result = await connection.runAndReadAll(
        `
        COPY (
          SELECT part_id, ldraw_color_id AS ldraw_color ${metadata}
          FROM read_parquet($1) WITH ORDINALITY
          WHERE ldraw_color_id IS NOT NULL
          QUALIFY row_number() OVER (PARTITION BY part_id, ldraw_color_id ORDER BY ordinality) = 1
          ORDER BY part_id, ldraw_color
        ) TO $2 (FORMAT CSV, HEADER true)
      `,
        [input, path],
      );
      process.stderr.write(`Wrote ${String(result.getRows()[0]?.[0])} rows to ${output}\n`);
    });
  });
}

if (import.meta.main) {
  void runCommand(async () => buildJobs(Bun.argv.slice(2)));
}
