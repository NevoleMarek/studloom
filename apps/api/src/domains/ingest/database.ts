import { Database } from "bun:sqlite";
import { link, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import paths from "node:path";
import { checksum } from "./bulk";

export function source(db: Database, name: string, metadata: unknown) {
  db.query("INSERT OR REPLACE INTO sources VALUES(?,?)").run(name, JSON.stringify(metadata));
}
interface WriteOptions {
  target: string;
  from?: string;
}
function copyDatabase(from: string, temporary: string) {
  using original = new Database(from, { readonly: true });
  original.query("VACUUM INTO ?").run(temporary);
}
async function transaction<T>(temporary: string, build: (db: Database) => Promise<T>) {
  using db = new Database(temporary, { create: true });
  db.run("BEGIN");
  const result = await build(db);
  db.run("COMMIT");
  return result;
}
export async function writeDatabase<T>(
  { target, from }: WriteOptions,
  build: (db: Database) => Promise<T>,
) {
  await mkdir(paths.dirname(target), { recursive: true });
  const dir = await mkdtemp(
    paths.join(paths.dirname(target), `.${paths.basename(target)}.building-`),
  );
  const temporary = paths.join(dir, "catalog.sqlite");
  try {
    if (from !== undefined) {
      copyDatabase(from, temporary);
    }
    const result = await transaction(temporary, build);
    await (from === undefined ? rename : link)(temporary, target);
    return result;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
export interface CopyOptions {
  sourceDb: string;
  outputDb: string;
  revision: string;
}
interface CopyMetadata {
  operation: string;
  provenance: string;
}
export async function copyCatalog(
  options: CopyOptions,
  { operation, provenance }: CopyMetadata,
  update: (db: Database) => Promise<Record<string, unknown>>,
) {
  if (paths.resolve(options.sourceDb) === paths.resolve(options.outputDb)) {
    throw new Error(`${operation} requires a separate output database`);
  }
  if (await Bun.file(options.outputDb).exists()) {
    throw new Error(`Output database already exists: ${options.outputDb}`);
  }
  await writeDatabase({ target: options.outputDb, from: options.sourceDb }, async (db) => {
    const original = db
      .query<{ revision: string }, []>("SELECT revision FROM catalog_meta WHERE id=1")
      .get();
    if (!original || !options.revision || original.revision === options.revision) {
      throw new Error(`${operation} requires a new catalog revision`);
    }
    const extra = await update(db);
    db.query("UPDATE catalog_meta SET revision=? WHERE id=1").run(options.revision);
    source(db, provenance, {
      revision: original.revision,
      sha256: await checksum(options.sourceDb),
      ...extra,
    });
  });
}
