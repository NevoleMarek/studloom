import paths from "node:path";
import { parseArgs } from "node:util";
import { requiredFlag } from "./cli-options";
import { refreshCatalogGeometry } from "./refresh";

async function main() {
  const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      help: { type: "boolean", short: "h" },
      "source-db": { type: "string" },
      "output-db": { type: "string" },
      revision: { type: "string" },
      "ldraw-dir": { type: "string" },
      "colors-csv": { type: "string" },
    },
  });
  if (values.help === true) {
    process.stdout.write(
      "Usage: refresh-geometry --source-db FILE --output-db FILE --revision REV --ldraw-dir DIR --colors-csv FILE [-h | --help]\n",
    );
    return;
  }
  const outputDb = requiredFlag(values, "output-db");
  await refreshCatalogGeometry({
    sourceDb: requiredFlag(values, "source-db"),
    outputDb,
    revision: requiredFlag(values, "revision"),
    ldrawDir: requiredFlag(values, "ldraw-dir"),
    colorsCsv: requiredFlag(values, "colors-csv"),
  });
  process.stdout.write(`Refreshed catalog: ${paths.resolve(outputDb)}\n`);
}

if (import.meta.main) {
  await main();
}
