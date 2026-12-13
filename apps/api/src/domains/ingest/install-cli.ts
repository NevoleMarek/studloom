import { Database } from "bun:sqlite";
import { hasReadyCatalogPair } from "@api/lib/catalog-readiness";
import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import path from "node:path";
import { localCatalogDirectory } from "@api/local-catalog";
import { extractLdraw } from "./extract";
import { importSnapshot } from "./ingest-cli";
import { downloadSnapshot } from "./snapshot";

interface Sources {
  directory: string;
  library: string;
}

async function downloadSources(directory: string): Promise<Sources> {
  process.stdout.write("Downloading the Rebrickable catalog and LDraw library…\n");
  await downloadSnapshot(directory, true);
  process.stdout.write("Extracting the LDraw library…\n");
  const library = await extractLdraw(
    path.join(directory, "complete.zip"),
    path.join(directory, "library"),
  );
  return { directory, library };
}

async function buildSnapshot(snapshot: string, localSources?: Sources) {
  const sources = localSources ?? (await downloadSources(snapshot));
  const database = path.join(snapshot, "catalog.sqlite");
  const revision = path.basename(snapshot);
  process.stdout.write("Building the catalog. This step can take several minutes…\n");
  await importSnapshot({
    directory: sources.directory,
    outputDb: database,
    revision,
    ldrawDir: sources.library,
  });
  using db = new Database(database, { readonly: true });
  if (!hasReadyCatalogPair(db)) {
    throw new Error("The new snapshot has no generation-ready part/color pairs.");
  }
  return database;
}

export async function installCatalog(directory: string, localSources?: Sources) {
  await mkdir(directory, { recursive: true });
  const snapshot = await mkdtemp(path.join(directory, "snapshot-"));
  try {
    const database = await buildSnapshot(snapshot, localSources);
    const selection = path.join(snapshot, "activate");
    await Bun.write(selection, `${JSON.stringify(path.basename(snapshot))}\n`);
    await rename(selection, path.join(directory, "current.json"));
    return database;
  } catch (error) {
    await rm(snapshot, { recursive: true, force: true });
    throw error;
  }
}

if (import.meta.main) {
  try {
    const database = await installCatalog(localCatalogDirectory);
    process.stdout.write(`Full catalog installed at ${database}\n`);
    process.stdout.write(
      "If you set LEGO_ART_CATALOG_DB, remove that setting to use this installation.\nSave your project, stop and restart the local app, then reopen Collections.\n",
    );
  } catch (error) {
    process.stderr.write(
      `Installation failed: ${error instanceof Error ? error.message : String(error)}\nCheck your connection, disk space and folder permissions, then open the installer again.\n`,
    );
    process.exitCode = 1;
  }
}
