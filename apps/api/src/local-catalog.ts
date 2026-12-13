import { createRequire } from "node:module";
import path from "node:path";

// Both src/ and the bundled dist/ are one level below apps/api.
export const localCatalogDirectory = path.resolve(import.meta.dir, "../../../.local-catalog");
const loadSelection = createRequire(import.meta.url);

export function installedCatalogPath(directory = localCatalogDirectory) {
  let snapshot: unknown;
  try {
    snapshot = loadSelection(path.join(directory, "current.json"));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "MODULE_NOT_FOUND") {
      return null;
    }
    throw error;
  }
  if (typeof snapshot !== "string" || !/^snapshot-[A-Za-z0-9]+$/u.test(snapshot)) {
    throw new Error("Invalid local catalog selection. Run Install Full Catalog again.");
  }
  return path.join(directory, snapshot, "catalog.sqlite");
}
