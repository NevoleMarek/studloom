import { useCallback, useState, type RefObject } from "react";
import type { CollectionKey, TileCatalogEntry } from "../lib/mosaic-types";
import { fetchAllCatalogParts } from "../lib/mosaic-api";
import { isReady, entryKey, type BasicSelection } from "./basic-selection";
import type { CollectionView } from "./collection-tabs";
export type SelectedEntry = TileCatalogEntry & { originScope: CollectionKey };
export function useCollectionSelection({
  basic,
  selectionRevision,
  view,
  browsedTheme,
  matchingSelection,
  debouncedQuery,
}: {
  basic: BasicSelection;
  selectionRevision: RefObject<number>;
  view: CollectionView;
  browsedTheme: CollectionKey;
  matchingSelection: SelectedEntry[];
  debouncedQuery: string;
}) {
  const onChange = basic.change;
  function clearOrigin(origin: CollectionKey) {
    selectionRevision.current++;
    if (origin === "basic") basic.resetSizes();
    onChange((current) =>
      current.filter((entry) => entry.originScope !== origin),
    );
  }
  const [bulkPending, setBulkPending] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const toggleEntry = useCallback(
    (entry: TileCatalogEntry, value: boolean) => {
      if (value && !isReady(entry)) return;
      const key = entryKey(entry);
      selectionRevision.current++;
      onChange((current) =>
        value
          ? current.some((item) => entryKey(item) === key)
            ? current
            : [...current, { ...entry, originScope: browsedTheme }]
          : current.filter((item) => entryKey(item) !== key),
      );
    },
    [onChange, browsedTheme, selectionRevision],
  );
  async function changeMatching(select: boolean) {
    if (view === "selected") {
      if (!select) {
        selectionRevision.current++;
        const keys = new Set(matchingSelection.map(entryKey));
        onChange((current) =>
          current.filter((entry) => !keys.has(entryKey(entry))),
        );
      }
      return;
    }
    const revision = ++selectionRevision.current;
    const originScope = browsedTheme;
    setBulkPending(true);
    setBulkError(null);
    try {
      const matching = (
        await fetchAllCatalogParts({
          query: debouncedQuery,
          collections: [browsedTheme],
        })
      ).filter(isReady);
      if (selectionRevision.current !== revision) return;
      const keys = new Set(matching.map(entryKey));
      onChange((current) => {
        if (selectionRevision.current !== revision) return current;
        if (!select)
          return current.filter((entry) => !keys.has(entryKey(entry)));
        const selected = new Set(current.map(entryKey));
        return [
          ...current,
          ...matching
            .filter((entry) => !selected.has(entryKey(entry)))
            .map((entry) => ({ ...entry, originScope })),
        ];
      });
    } catch {
      if (selectionRevision.current === revision)
        setBulkError("Could not update matching pieces. Try again.");
    } finally {
      setBulkPending(false);
    }
  }
  return {
    clearOrigin,
    bulkPending,
    bulkError,
    setBulkError,
    toggleEntry,
    changeMatching,
  };
}
