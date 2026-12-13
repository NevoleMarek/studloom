import { expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { failure, workspace } from "./fixture.test-support";
import { extractLdraw } from "./extract";
import { downloadSnapshot } from "./snapshot";

test("archive extraction rejects an unsafe member before creating the destination or writing any files", async () => {
  await using fx = await workspace();
  const archive = path.join(fx.dir, "complete.zip"),
    dest = path.join(fx.dir, "library");
  const first = path.join(dest, "ldraw/parts/fixture.dat");
  await Bun.write(
    archive,
    Buffer.from(
      "UEsDBBQAAAAAAOMKfV3uQOUFBwAAAAcAAAAXAAAAbGRyYXcvcGFydHMvZml4dHVyZS5kYXRmaXh0dXJlUEsDBBQAAAAAAOMKfV3uQOUFBwAAAAcAAAAKAAAALi4vYmFkLmRhdGZpeHR1cmVQSwECFAMUAAAAAADjCn1d7kDlBQcAAAAHAAAAFwAAAAAAAAAAAAAAgAEAAAAAbGRyYXcvcGFydHMvZml4dHVyZS5kYXRQSwECFAMUAAAAAADjCn1d7kDlBQcAAAAHAAAACgAAAAAAAAAAAAAAgAE8AAAALi4vYmFkLmRhdFBLBQYAAAAAAgACAH0AAABrAAAAAAA=",
      "base64",
    ),
  );
  expect(await failure(extractLdraw(archive, dest))).toMatch(/path|fileName/iu);
  expect(await Bun.file(first).exists()).toBe(false);
  const files = await readdir(fx.dir);
  expect(files).not.toContain("library");
  expect(files).not.toContain("bad.dat");
});
test("existing extracted files are compared with archive contents", async () => {
  await using fx = await workspace();
  const archive = path.join(fx.dir, "complete.zip"),
    dest = path.join(fx.dir, "library");
  const first = path.join(dest, "ldraw/parts/fixture.dat");
  await Bun.write(
    archive,
    Buffer.from(
      "UEsDBBQAAAAAAOMKfV3uQOUFBwAAAAcAAAAXAAAAbGRyYXcvcGFydHMvZml4dHVyZS5kYXRmaXh0dXJlUEsBAhQDFAAAAAAA4wp9Xe5A5QUHAAAABwAAABcAAAAAAAAAAAAAAIABAAAAAGxkcmF3L3BhcnRzL2ZpeHR1cmUuZGF0UEsFBgAAAAABAAEARQAAADwAAAAAAA==",
      "base64",
    ),
  );
  expect(await extractLdraw(archive, dest)).toBe(path.join(dest, "ldraw"));
  expect(await Bun.file(first).text()).toBe("fixture");
  await extractLdraw(archive, dest);
  await Bun.write(first, "different");
  expect(await failure(extractLdraw(archive, dest))).toContain("differs");
});
test("a cached snapshot checksum mismatch stops the download before replacing the source", async () => {
  await using fx = await workspace();
  const file = path.join(fx.dir, "part_categories.csv.gz");
  await Bun.write(file, "original bytes");
  await Bun.write(
    path.join(fx.dir, "snapshot.json"),
    JSON.stringify({ files: { "part_categories.csv.gz": { sha256: "bad" } } }),
  );
  expect(await failure(downloadSnapshot(fx.dir))).toContain("checksum mismatch");
  expect(await Bun.file(file).text()).toBe("original bytes");
});
