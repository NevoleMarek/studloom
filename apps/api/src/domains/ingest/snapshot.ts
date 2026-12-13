import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, rename, rm } from "node:fs/promises";
import path from "node:path";
import { type Manifest, checksum, loadManifest } from "./bulk";

const files = [
  "part_categories",
  "parts",
  "colors",
  "elements",
  "inventory_parts",
  "inventories",
  "sets",
  "themes",
  "part_relationships",
];
interface Download {
  name: string;
  url: string;
}

async function snapshotManifest(filename: string): Promise<Manifest> {
  if (await Bun.file(filename).exists()) {
    return loadManifest(filename);
  }
  return {
    created_at: new Date().toISOString(),
    files: {},
    rebrickable_terms: "https://rebrickable.com/terms/",
    redistribution_license: "Unverified; local snapshot only. No image rights assumed.",
  };
}

async function writeBody(body: ReadableStream<Uint8Array>, temporary: string, name: string) {
  const hash = createHash("sha256");
  const handle = await open(temporary, "wx");
  let bytes = 0;
  try {
    await body.pipeTo(
      new WritableStream<Uint8Array>({
        async write(chunk) {
          bytes += chunk.byteLength;
          if (bytes > 512 * 1024 * 1024) {
            throw new Error(`Download exceeds 512 MiB: ${name}`);
          }
          hash.update(chunk);
          await handle.writeFile(chunk);
        },
      }),
    );
  } finally {
    await handle.close();
  }
  return { sha256: hash.digest("hex"), bytes };
}

async function download({ name, url }: Download, temporary: string) {
  const response = await fetch(url, {
    headers: { "User-Agent": "Studloom" },
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok || response.body === null) {
    throw new Error(`Snapshot download failed: ${response.status}`);
  }
  return {
    url,
    ...(await writeBody(response.body, temporary, name)),
    downloaded_at: new Date().toISOString(),
    etag: response.headers.get("etag"),
    last_modified: response.headers.get("last-modified"),
  };
}

async function cached(destination: string, previous?: { sha256: string }) {
  if (previous === undefined || !(await Bun.file(destination).exists())) {
    return false;
  }
  if (previous.sha256 !== (await checksum(destination))) {
    throw new Error(`Snapshot checksum mismatch: ${destination}`);
  }
  return true;
}

async function saveFile(file: Download, manifest: Manifest, filename: string) {
  const destination = path.join(path.dirname(filename), file.name);
  if (await cached(destination, manifest.files[file.name])) {
    return;
  }
  const temporary = `${destination}.${randomUUID()}.partial`;
  try {
    manifest.files[file.name] = await download(file, temporary);
    await rename(temporary, destination);
    await Bun.write(`${temporary}.json`, `${JSON.stringify(manifest, null, 2)}\n`);
    await rename(`${temporary}.json`, filename);
  } finally {
    await Promise.all(
      [temporary, `${temporary}.json`].map(async (filePath) => rm(filePath, { force: true })),
    );
  }
}

export async function downloadSnapshot(directory: string, includeLdraw = false) {
  await mkdir(directory, { recursive: true });
  const filename = path.join(directory, "snapshot.json");
  const manifest = await snapshotManifest(filename);
  const urls = files.map((name) => ({
    name: `${name}.csv.gz`,
    url: `https://cdn.rebrickable.com/media/downloads/${name}.csv.gz`,
  }));
  if (includeLdraw) {
    urls.push({
      name: "complete.zip",
      url: "https://library.ldraw.org/library/updates/complete.zip",
    });
  }
  await Array.fromAsync(urls, async (file) => saveFile(file, manifest, filename));
  return filename;
}
