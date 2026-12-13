import type { RecoveryCopy } from "./mosaic-project";

export type LocalDraft = {
  version: string;
  enabled: boolean;
  copy: RecoveryCopy | null;
};

const empty: LocalDraft = { version: "", enabled: true, copy: null };
export class DraftConflict extends Error {}

export function openRecoveryDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("lego-art-recovery", 2);
    open.onupgradeneeded = () => {
      const db = open.result;
      const store = db.objectStoreNames.contains("drafts")
        ? open.transaction!.objectStore("drafts")
        : db.createObjectStore("drafts");
      store.createIndex("slot", "slot", { unique: true });
      const old = store.get("current");
      old.onsuccess = () => {
        if (!old.result) return;
        const draft: LocalDraft = old.result;
        store.delete("current");
        store.add({ ...draft, slot: "current" }, draft.version);
      };
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      open.result.onversionchange = () => open.result.close();
      resolve(open.result);
    };
  });
}

export function readDraft(db: IDBDatabase): Promise<LocalDraft> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("drafts", "readonly");
    const get = tx.objectStore("drafts").index("slot").get("current");
    get.onsuccess = () => resolve(get.result ?? empty);
    get.onerror = () => reject(get.error);
  });
}

// Queue the entire transaction and commit before returning to the editor.
// Closing a tab can prevent any subsequent IDB request callback from running.
export function writeDraft(
  db: IDBDatabase,
  expected: string,
  draft: Pick<LocalDraft, "enabled" | "copy">,
) {
  const version = Array.from(crypto.getRandomValues(new Uint32Array(4))).join(
    "-",
  );
  const next = { ...draft, version };
  const tx = db.transaction("drafts", "readwrite");
  const store = tx.objectStore("drafts");
  // A stale tab cannot delete the current key. Adding the singleton slot
  // then violates its unique index and rolls back the transaction.
  if (draft.enabled) store.delete(expected);
  else store.clear();
  const added = store.add({ ...next, slot: "current" }, version);
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () =>
      reject(
        added.error?.name === "ConstraintError"
          ? new DraftConflict()
          : tx.error,
      );
  });
  tx.commit();
  return { next, done };
}
