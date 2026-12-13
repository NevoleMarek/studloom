import type { MosaicResponse, MosaicSelectionRequest } from "@lego-art/shared";
import { AppError } from "@api/app/errors";

interface StoredSelection {
  selection: MosaicSelectionRequest;
  revision: string;
  expires: number;
}

function retain<Value>(entries: Map<string, Value>, id: string, value: Value) {
  entries.set(id, value);
  if (entries.size > 32) {
    const oldest = entries.keys().next();
    if (oldest.done !== true) {
      entries.delete(oldest.value);
    }
  }
}

export function createMosaicRepository(now = () => performance.now()) {
  const selections = new Map<string, StoredSelection>();
  const mosaics = new Map<string, MosaicResponse>();
  return {
    saveSelection(selection: MosaicSelectionRequest, revision: string) {
      const time = now();
      for (const [key, item] of selections) {
        if (item.expires <= time) {
          selections.delete(key);
        }
      }
      const id = crypto.randomUUID().replaceAll("-", "");
      retain(selections, id, { selection, revision, expires: time + 30 * 60 * 1000 });
      return id;
    },
    getSelection(id: string) {
      const item = selections.get(id);
      if (item === undefined || item.expires <= now()) {
        selections.delete(id);
        throw new AppError(404, "Selection expired or no longer cached. Create a new selection.");
      }
      return item;
    },
    saveMosaic(mosaic: MosaicResponse) {
      retain(mosaics, mosaic.id, mosaic);
      return mosaic;
    },
    getMosaic(id: string) {
      const mosaic = mosaics.get(id);
      if (!mosaic) {
        throw new AppError(404, "Mosaic not found or no longer in this server's cache.");
      }
      return mosaic;
    },
  };
}

export type MosaicRepository = ReturnType<typeof createMosaicRepository>;
