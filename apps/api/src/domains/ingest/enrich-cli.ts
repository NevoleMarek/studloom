import paths from "node:path";
import { parseArgs } from "node:util";
import { requiredCsv } from "./bulk";
import { manifestPath, requiredFlag } from "./cli-options";
import { enrichCatalogThemes } from "./themes";

async function main() {
  const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      help: { type: "boolean", short: "h" },
      "csv-dir": { type: "string" },
      "source-db": { type: "string" },
      "output-db": { type: "string" },
      revision: { type: "string" },
    },
  });
  if (values.help === true) {
    process.stdout.write(
      "Usage: enrich-themes --csv-dir DIR --source-db FILE --output-db FILE --revision REV [-h | --help]\n",
    );
    return;
  }
  const directory = requiredFlag(values, "csv-dir"),
    outputDb = requiredFlag(values, "output-db");
  await enrichCatalogThemes({
    sourceDb: requiredFlag(values, "source-db"),
    outputDb,
    revision: requiredFlag(values, "revision"),
    themesCsv: await requiredCsv(directory, "themes"),
    setsCsv: await requiredCsv(directory, "sets"),
    inventoriesCsv: await requiredCsv(directory, "inventories"),
    inventoryPartsCsv: await requiredCsv(directory, "inventory_parts"),
    snapshotManifest: await manifestPath(directory),
  });
  process.stdout.write(`Enriched catalog: ${paths.resolve(outputDb)}\n`);
}

if (import.meta.main) {
  await main();
}
