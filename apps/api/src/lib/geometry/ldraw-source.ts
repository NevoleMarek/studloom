import { createHash } from "node:crypto";
import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { GeometryError } from "./errors";

export const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");
export interface Source {
  sha256: string;
  author: string;
  license: string;
}
export const linesOf = (text: string) => text.split(/\r\n|\n|\r/u);
async function existingFile(root: string, candidate: string) {
  if (!candidate.startsWith(root + path.sep)) {
    return null;
  }
  try {
    const canonical = await realpath(candidate);
    const info = await stat(canonical);
    return canonical.startsWith(root + path.sep) && info.isFile() ? canonical : null;
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      (error.code === "ENOENT" || error.code === "ENOTDIR")
    ) {
      return null;
    }
    throw error;
  }
}
export async function resolveModel(root: string, name: string) {
  const filename = name.replaceAll("\\", "/").toLowerCase();
  const file =
    (await existingFile(root, path.resolve(root, "parts", filename))) ??
    (await existingFile(root, path.resolve(root, "p", filename)));
  if (file === null) {
    throw new GeometryError(`Missing LDraw reference: ${name}`);
  }
  return file;
}
export async function readModel(filename: string, artwork: boolean) {
  const info = await stat(filename);
  if (info.size > 16 * 1024 * 1024) {
    throw new GeometryError("LDraw file exceeds 16 MiB");
  }
  const raw = await readFile(filename);
  return { lines: decodeLines(raw, artwork), hash: sha256(raw) };
}
function decodeLines(raw: Uint8Array, artwork: boolean) {
  try {
    return linesOf(new TextDecoder("utf-8", { fatal: artwork }).decode(raw));
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error;
    }
    throw new GeometryError("Invalid UTF-8 in LDraw model");
  }
}
export function sourceMetadata(
  lines: string[],
  artwork: boolean,
  source: { key: string; hash: string },
): Source {
  const licenses = lines.filter((line) => line.startsWith("0 !LICENSE"));
  const authors = lines.filter((line) => line.startsWith("0 Author:"));
  if (
    artwork &&
    (licenses.length === 0 ||
      licenses.some((line) => line !== "0 !LICENSE Licensed under CC BY 4.0 : see CAreadme.txt"))
  ) {
    throw new GeometryError(`Unsupported artwork license: ${source.key}`);
  }
  return {
    sha256: source.hash,
    author: (artwork ? authors.map((line) => line.replace(/^0 Author: /u, "")) : authors).join(
      "\n",
    ),
    license: artwork ? "CC BY 4.0" : licenses.join("\n"),
  };
}
