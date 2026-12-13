import { mkdir, rename, rm } from "node:fs/promises";
import paths from "node:path";

export class UsageError extends Error {
  public override name = "UsageError";
}

export function required(value: string | undefined, flag: string) {
  if (value === undefined) {
    throw new UsageError(`Missing required option --${flag}`);
  }
  return value;
}

export async function runCommand(action: () => Promise<void>) {
  try {
    await action();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    const parseError =
      error instanceof TypeError &&
      "code" in error &&
      String(error.code).startsWith("ERR_PARSE_ARGS");
    process.exitCode = error instanceof UsageError || parseError ? 2 : 1;
  }
}

export async function writeOutput(path: string, write: (temporary: string) => Promise<void>) {
  await mkdir(paths.dirname(path), { recursive: true });
  const temporary = `${path}.${crypto.randomUUID()}.tmp`;
  try {
    await write(temporary);
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}
