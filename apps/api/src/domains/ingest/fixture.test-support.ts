import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import paths from "node:path";
import type { BuildOptions } from "./ingest";

export async function workspace() {
  const dir = await mkdtemp(paths.join(os.tmpdir(), "lego-art-ingest-"));
  const fixtures = paths.join(import.meta.dir, "../../../tests/fixtures");
  const csv = (name: string) => paths.join(fixtures, "rebrickable", `${name}.csv`);
  const options: BuildOptions = {
    partCategoriesCsv: csv("part_categories"),
    partsCsv: csv("parts"),
    colorsCsv: csv("colors"),
    elementsCsv: csv("elements"),
    outputDb: paths.join(dir, "catalog.sqlite"),
    revision: "test-rev",
  };
  const write = async (name: string, data: string) => {
    const file = paths.join(dir, `${name}.csv`);
    await Bun.write(file, data);
    return file;
  };
  return {
    dir,
    options,
    write,
    library: paths.join(fixtures, "ldraw"),
    async [Symbol.asyncDispose]() {
      await rm(dir, { recursive: true, force: true });
    },
  };
}

export async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Error) {
      return error.message;
    }
    throw error;
  }
  throw new Error("Expected operation to fail");
}
export type Fixture = Awaited<ReturnType<typeof workspace>>;
