import { open } from "node:fs/promises";
import path from "node:path";

function addKeywords(line: string, keys: Set<string>) {
  for (const keyword of line.slice("0 !KEYWORDS".length).split(",")) {
    const id = /^Rebrickable\s+(?<id>[a-z0-9._-]+)$/iu.exec(keyword.trim())?.groups?.id;
    if (id !== undefined) {
      keys.add(id);
    }
  }
}
async function fileKeywords(file: string) {
  const handle = await open(file);
  const keys = new Set<string>();
  try {
    for await (const line of handle.readLines()) {
      if (line.trim() !== "" && !line.startsWith("0")) {
        break;
      }
      if (line.startsWith("0 !KEYWORDS")) {
        addKeywords(line, keys);
      }
    }
  } finally {
    await handle.close();
  }
  return keys;
}

export async function discoverKeywordMappings(
  library: string,
): Promise<[Record<string, string>, Set<string>]> {
  const folder = path.join(library, "parts");
  const candidates = new Map<string, Set<string>>();
  for await (const name of new Bun.Glob("*.dat").scan({ cwd: folder, onlyFiles: true })) {
    for (const id of await fileKeywords(path.join(folder, name))) {
      const models = candidates.get(id) ?? new Set<string>();
      models.add(name);
      candidates.set(id, models);
    }
  }
  return uniqueMappings(candidates);
}
function uniqueMappings(
  candidates: Map<string, Set<string>>,
): [Record<string, string>, Set<string>] {
  const mappings: Record<string, string> = {};
  Object.setPrototypeOf(mappings, null);
  const ambiguous = new Set<string>();
  for (const [id, models] of candidates) {
    const [first] = models;
    if (models.size === 1 && first !== undefined) {
      mappings[id] = first;
    } else {
      ambiguous.add(id);
    }
  }
  return [mappings, ambiguous];
}
