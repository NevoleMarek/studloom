import { AppError } from "@api/app/errors";
import type { MosaicRepository } from "./memory-repository";
import type { uploadQuery } from "./query";
import type { MosaicSelectionRequest, TileCatalogEntry } from "@lego-art/shared";
import { MosaicRequestError } from "./errors";
import type { MosaicServices } from "@api/mosaic-services";

const entryKey = (entry: TileCatalogEntry) => `${entry.part_id}:${entry.color_id}`;

export function resolveEntries(services: MosaicServices, selection: MosaicSelectionRequest) {
  const keys = new Set(selection.allowed ?? selection.excluded);
  for (const key of keys) {
    if (!/^[^:\s]{1,120}:[0-9]+$/u.test(key)) {
      throw new MosaicRequestError("Catalog selections use existing part_id:color_id keys.");
    }
  }
  const entries = services.getCatalogEntries(keys);
  if (entries.length !== keys.size) {
    throw new MosaicRequestError("Select existing part/color entries.");
  }
  return validateEntries(services, filterCollections(services, selection, { keys, entries }));
}

function filterCollections(
  services: MosaicServices,
  selection: MosaicSelectionRequest,
  { keys, entries }: { keys: Set<string>; entries: TileCatalogEntry[] },
) {
  if (selection.all_supported || selection.collections !== null) {
    const universe = services.getSupportedCatalogEntries(new Set(), selection.collections);
    if (selection.collections !== null) {
      const valid = new Set(universe.map((entry) => entryKey(entry)));
      if ([...keys].some((key) => !valid.has(key))) {
        throw new MosaicRequestError(
          "Select or exclude only generation-ready entries in the chosen collections.",
        );
      }
    }
    if (selection.all_supported) {
      return universe.filter((entry) => !keys.has(entryKey(entry)));
    }
  }
  return entries;
}

function validateEntries(services: MosaicServices, entries: TileCatalogEntry[]) {
  if (entries.length === 0) {
    throw new MosaicRequestError(
      "No generation-ready combinations remain in these collections. Select another collection or restore some combinations.",
    );
  }
  services.validatePalette(entries);
  return entries;
}

export function uploadSelection(
  query: ReturnType<typeof uploadQuery>,
  catalogRevision: string,
  repository: MosaicRepository,
) {
  if (query.selectionId === null) {
    return {
      allowed: query.allowed,
      collections: query.collections,
      all_supported: false,
      excluded: [],
    };
  }
  const { revision, selection } = repository.getSelection(query.selectionId);
  verifyCatalogRevision(revision, catalogRevision);
  verifyCollections(query.collections, selection.collections);
  return selection;
}
export function verifyCatalogRevision(
  expected: string,
  current: string,
  detail = "Catalog changed. Create a new selection for these collections.",
) {
  if (expected !== current) {
    throw new AppError(409, detail);
  }
}

function verifyCollections(requestedKeys: string[] | null, storedKeys: string[] | null) {
  if (requestedKeys !== null) {
    const stored = new Set(storedKeys);
    const requested = new Set(requestedKeys);
    if (stored.size !== requested.size || [...requested].some((key) => !stored.has(key))) {
      throw new MosaicRequestError("Collections must match the selection token.");
    }
  }
}
