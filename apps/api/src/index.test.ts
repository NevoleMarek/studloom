import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

test("API startup fails without creating a missing configured catalog", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "lego-art-startup-"));
  const catalog = path.join(directory, "missing.sqlite");
  try {
    const child = Bun.spawn(
      [process.execPath, "--no-env-file", path.join(import.meta.dir, "index.ts")],
      {
        env: { NODE_ENV: "production", PORT: "49158", LEGO_ART_CATALOG_DB: catalog },
        stderr: "pipe",
        stdout: "ignore",
        timeout: 3000,
        killSignal: "SIGKILL",
      },
    );

    expect(await child.exited).toBe(1);
    expect(await child.stderr.text()).toContain("SQLITE_CANTOPEN");
    expect(await Bun.file(catalog).exists()).toBe(false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
