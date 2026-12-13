import { createHash } from "node:crypto";
import { lstat, mkdir, open, rm } from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";
import { type Entry, type ZipFile, openPromise } from "yauzl";
import { checksum } from "./bulk";

async function assertNoSymlink(target: string) {
  try {
    const info = await lstat(target);
    if (info.isSymbolicLink()) {
      throw new Error("Unsafe existing extraction path");
    }
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
      throw error;
    }
  }
}

async function assertSafeTarget(root: string, entry: Entry) {
  const parts = entry.fileName.split("/");
  if (entry.fileName.includes(":") || parts.includes("..") || entry.fileName.startsWith("/")) {
    throw new Error("Unsafe LDraw archive path");
  }
  if (
    Math.floor(entry.externalFileAttributes / 2 ** 28) === 0o12 ||
    entry.uncompressedSize > 16 * 1024 * 1024
  ) {
    throw new Error("Unsafe LDraw archive member");
  }
  let target = root;
  await Array.fromAsync(["", ...parts], async (part) => {
    target = path.join(target, part);
    await assertNoSymlink(target);
  });
}

async function checkedEntries(zip: ZipFile, root: string) {
  if (zip.entryCount > 100_000) {
    throw new Error("LDraw archive exceeds file-count limit");
  }
  let bytes = 0;
  const entries = await Array.fromAsync(zip.eachEntry(), async (entry) => {
    bytes += entry.uncompressedSize;
    if (bytes > 1024 ** 3) {
      throw new Error("LDraw archive exceeds expanded-byte limit");
    }
    await assertSafeTarget(root, entry);
    return entry;
  });
  return entries.filter((entry) => !entry.fileName.endsWith("/"));
}

async function verifyExisting(stream: Readable, target: string) {
  const hash = createHash("sha256");
  for await (const chunk of stream) {
    if (!Buffer.isBuffer(chunk)) {
      throw new TypeError("Invalid archive data");
    }
    hash.update(chunk);
  }
  if (hash.digest("hex") !== (await checksum(target))) {
    throw new Error(`Extracted LDraw file differs: ${target}`);
  }
}

async function extract(zip: ZipFile, entry: Entry, root: string) {
  const target = path.join(root, entry.fileName);
  const stream = await zip.openReadStreamPromise(entry);
  if (await Bun.file(target).exists()) {
    await verifyExisting(stream, target);
    return;
  }
  await writeNew(target, stream);
}

async function writeNew(target: string, stream: Readable) {
  await mkdir(path.dirname(target), { recursive: true });
  const handle = await open(target, "wx");
  try {
    await handle.writeFile(stream);
  } catch (error) {
    await rm(target, { force: true });
    throw error;
  } finally {
    await handle.close();
  }
}

export async function extractLdraw(archive: string, directory: string) {
  const zip = await openPromise(archive, { autoClose: false });
  try {
    const entries = await checkedEntries(zip, path.resolve(directory));
    await mkdir(directory, { recursive: true });
    await Array.fromAsync(entries, async (entry) => extract(zip, entry, directory));
  } finally {
    zip.close();
  }
  return path.join(directory, "ldraw");
}
