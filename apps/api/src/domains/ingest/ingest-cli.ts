import paths from "node:path";
import { parseArgs } from "node:util";
import { findCsv, requiredCsv } from "./bulk";
import { manifestPath, requiredFlag } from "./cli-options";
import { extractLdraw } from "./extract";
import { buildCatalog } from "./ingest";
import { coverageReport } from "./report";
import { downloadSnapshot } from "./snapshot";

function argumentsForIngest() {
  const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      help: { type: "boolean", short: "h" },
      "csv-dir": { type: "string" },
      "output-db": { type: "string" },
      revision: { type: "string" },
      download: { type: "boolean" },
      "download-ldraw": { type: "boolean" },
      "ldraw-dir": { type: "string" },
      "mapping-csv": { type: "string" },
    },
  });
  if (values.help === true) {
    process.stdout.write(
      "Usage: ingest-rebrickable --csv-dir DIR --output-db FILE [--revision REV] [--download] [--download-ldraw] [--ldraw-dir DIR] [--mapping-csv FILE] [-h | --help]\n",
    );
    return null;
  }
  return values;
}

async function main() {
  const values = argumentsForIngest();
  if (!values) {
    return;
  }
  const directory = requiredFlag(values, "csv-dir"),
    outputDb = requiredFlag(values, "output-db");
  if (values.download === true || values["download-ldraw"] === true) {
    await downloadSnapshot(directory, values["download-ldraw"]);
  }
  const ldrawDir =
    values["download-ldraw"] === true
      ? await extractLdraw(
          paths.join(directory, "complete.zip"),
          paths.join(directory, "ldraw-library"),
        )
      : values["ldraw-dir"];
  const revision =
    (values.revision ?? "") === ""
      ? new Date()
          .toISOString()
          .replaceAll(":", "")
          .replace(/\.\d+Z$/u, "Z")
      : (values.revision ?? "");
  const report = await importSnapshot({
    directory,
    outputDb,
    revision,
    ldrawDir,
    mappingCsv: values["mapping-csv"],
  });
  process.stdout.write(report);
}

interface SnapshotOptions {
  directory: string;
  outputDb: string;
  revision: string;
  ldrawDir?: string | undefined;
  mappingCsv?: string | undefined;
}

export async function importSnapshot({
  directory,
  outputDb,
  revision,
  ldrawDir,
  mappingCsv,
}: SnapshotOptions) {
  const count = await buildCatalog({
    partCategoriesCsv: await requiredCsv(directory, "part_categories"),
    partsCsv: await requiredCsv(directory, "parts"),
    colorsCsv: await requiredCsv(directory, "colors"),
    elementsCsv: await requiredCsv(directory, "elements"),
    inventoryPartsCsv: await findCsv(directory, "inventory_parts"),
    inventoriesCsv: await findCsv(directory, "inventories"),
    setsCsv: await findCsv(directory, "sets"),
    themesCsv: await findCsv(directory, "themes"),
    partRelationshipsCsv: await findCsv(directory, "part_relationships"),
    outputDb,
    revision,
    ldrawDir,
    mappingCsv,
    snapshotManifest: await manifestPath(directory),
  });
  return writeCoverage(outputDb, revision, count);
}

async function writeCoverage(outputDb: string, revision: string, count: number) {
  const report = `${JSON.stringify(coverageReport(outputDb, revision, count), null, 2)}\n`;
  const { dir, name } = paths.parse(outputDb);
  await Bun.write(paths.join(dir, `${name}.coverage.json`), report);
  return report;
}

if (import.meta.main) {
  await main();
}
