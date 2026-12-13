import { CollectionTabs } from "./collection-tabs";
import {
  useCollectionSelection,
  type SelectedEntry,
} from "./use-collection-selection";
export type { SelectedEntry } from "./use-collection-selection";
import {
  SelectedOrigins,
  SelectedBasicFamilies,
} from "./selected-collection-summaries";
import { ThemeTree } from "./theme-tree";
import { CollectionsResizeHandle } from "./collections-resize-handle";
import { useCollectionResults } from "./use-collection-results";
import { CollectionResults } from "./collection-results";
import { PALETTE_REVISION } from "@lego-art/shared";
import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { CATALOG_PAGE_SIZE, fetchThemeCatalog } from "../lib/mosaic-api";
import type {
  BrickFamily,
  CollectionKey,
  TileCatalogEntry,
} from "../lib/mosaic-types";
import {
  BasicFamilyPicker,
  entryKey,
  type BasicSelection,
} from "./basic-selection";
export { isReady, entryKey } from "./basic-selection";
import type { CollectionsWidth } from "./use-collections-width";

export function sameSelection(a: TileCatalogEntry[], b: TileCatalogEntry[]) {
  const keys = (entries: TileCatalogEntry[]) =>
    entries.map(entryKey).sort().join("\n");
  return keys(a) === keys(b);
}

type Props = {
  starterPresets?: ReactNode;
  originNames?: Partial<Record<CollectionKey, string>>;
  sizing: CollectionsWidth;
  basic: BasicSelection;
  selection: SelectedEntry[];
  selectionRevision: RefObject<number>;
  browsedTheme: CollectionKey;
  onBrowseTheme: (theme: CollectionKey) => void;
  onClose: () => void;
  restoreFocus: () => void;
};

export function CollectionsExplorer({
  starterPresets,
  sizing,
  originNames,
  basic,
  selection,
  selectionRevision,
  browsedTheme,
  onBrowseTheme,
  onClose,
  restoreFocus,
}: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<"browse" | "selected">("browse");
  const tabsId = useId();
  const [brickFamily, setBrickFamily] = useState<BrickFamily>();
  const activeFamily = browsedTheme === "basic" ? brickFamily : undefined;
  const basicBrowse = view === "browse" && browsedTheme === "basic";
  const themes = useQuery({
    queryKey: ["catalog", "themes", PALETTE_REVISION],
    queryFn: fetchThemeCatalog,
  });
  const selectedSearch = useRef<HTMLInputElement>(null);
  function focusAfterClear(button: HTMLButtonElement, selector: string) {
    const group = Array.from(
      dialogRef.current?.querySelectorAll<HTMLButtonElement>(selector) ?? [],
    );
    const index = group.indexOf(button);
    (group[index + 1] ?? group[index - 1] ?? selectedSearch.current)?.focus();
  }
  const results = useCollectionResults(
    view,
    browsedTheme,
    selection,
    themes.data?.revision,
  );
  const {
    setSelectedLimit,
    matchingSelection,
    debouncedQuery,
    catalog,
    total,
    query,
  } = results;
  const {
    clearOrigin,
    bulkPending,
    bulkError,
    setBulkError,
    toggleEntry,
    changeMatching,
  } = useCollectionSelection({
    basic,
    selectionRevision,
    view,
    browsedTheme,
    matchingSelection,
    debouncedQuery,
  });
  const [hierarchyOpen, setHierarchyOpen] = useState(true);
  const searchRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const emptyBrowse = useRef<HTMLButtonElement>(null);
  const selectedKeys = new Set(selection.map(entryKey));
  const selectedCount = selection.length;
  function browseTheme(theme: CollectionKey, family?: BrickFamily) {
    onBrowseTheme(theme);
    setBrickFamily(family);
    setView("browse");
    setSelectedLimit(CATALOG_PAGE_SIZE);
    setBulkError(null);
  }
  const hadPicks = useRef(selectedCount > 0);
  useLayoutEffect(() => {
    if (
      view === "selected" &&
      hadPicks.current &&
      !selectedCount &&
      document.activeElement === document.body
    )
      emptyBrowse.current?.focus();
    hadPicks.current = selectedCount > 0;
  }, [selectedCount, view]);
  const emptyTheme =
    !selectedCount &&
    view === "browse" &&
    browsedTheme !== "basic" &&
    catalog.isSuccess &&
    !total &&
    !query;
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="collections-backdrop" />
        <Dialog.Content
          className="collections-dialog"
          data-docked={sizing.enabled}
          ref={dialogRef}
          style={sizing.style}
          aria-modal={true}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            if (
              window.matchMedia?.("(pointer: coarse), (width < 60rem)").matches
            )
              headingRef.current?.focus();
            else (searchRef.current ?? headingRef.current)?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            restoreFocus();
          }}
          onKeyDown={(event) => {
            const field = event.target;
            if (
              event.key === "Enter" &&
              !event.nativeEvent.isComposing &&
              field instanceof HTMLInputElement &&
              field.type === "search"
            ) {
              event.preventDefault();
              field.blur();
            }
          }}
        >
          <CollectionsResizeHandle sizing={sizing} dialogRef={dialogRef} />
          <header className="collections-header">
            <Dialog.Title ref={headingRef} tabIndex={-1}>
              Collections
            </Dialog.Title>
            <Dialog.Close
              className="button secondary"
              aria-label="Close Collections"
            >
              Close
            </Dialog.Close>
          </header>
          <CollectionTabs
            tabsId={tabsId}
            view={view}
            onChange={(next) => {
              setSelectedLimit(CATALOG_PAGE_SIZE);
              setView(next);
              setBulkError(null);
            }}
          />
          {(basic.canUndo || basic.canRedo) && (
            <div className="catalog-undo">
              <button
                type="button"
                className="button secondary"
                disabled={!basic.canUndo}
                onClick={() => basic.travel("undo")}
              >
                Undo collection change
              </button>
              <button
                type="button"
                className="button secondary"
                disabled={!basic.canRedo}
                onClick={() => basic.travel("redo")}
              >
                Redo collection change
              </button>
            </div>
          )}
          <div
            className="collections-body"
            data-view={view}
            role="tabpanel"
            id={`${tabsId}-results`}
            aria-labelledby={`${tabsId}-${view}`}
          >
            <div className="collections-hierarchy" hidden={view === "selected"}>
              <button
                type="button"
                className="button secondary hierarchy-toggle"
                aria-expanded={hierarchyOpen}
                aria-controls="collection-hierarchy"
                onClick={() => setHierarchyOpen(!hierarchyOpen)}
              >
                Collections {hierarchyOpen ? "⌄" : "›"}
              </button>
              <div
                id="collection-hierarchy"
                className={
                  hierarchyOpen
                    ? "hierarchy-content"
                    : "hierarchy-content collapsed"
                }
              >
                {starterPresets}
                <ThemeTree
                  activeTheme={browsedTheme}
                  activeFamily={activeFamily}
                  families={themes.data?.basic_families}
                  onBrowse={browseTheme}
                  searchRef={searchRef}
                />
              </div>
            </div>
            <div className="collections-tiles">
              {view === "selected" && (
                <SelectedOrigins
                  selection={selection}
                  focusAfterClear={focusAfterClear}
                  originNames={originNames}
                  themes={themes.data}
                  clearOrigin={clearOrigin}
                />
              )}
              {basicBrowse ? (
                <div className="collections-results">
                  {activeFamily ? (
                    <BasicFamilyPicker
                      family={activeFamily}
                      basic={basic}
                      revision={themes.data?.revision}
                    />
                  ) : (
                    <p>Choose a Basic family to select sizes and colors.</p>
                  )}
                </div>
              ) : view === "selected" && !selectedCount ? (
                <div className="collections-empty">
                  <p>No pieces selected.</p>
                  <button
                    type="button"
                    ref={emptyBrowse}
                    className="button secondary"
                    onClick={() => {
                      setView("browse");
                      document.getElementById(`${tabsId}-browse`)?.focus();
                    }}
                  >
                    Browse pieces
                  </button>
                </div>
              ) : (
                <CollectionResults
                  results={results}
                  view={view}
                  browsedTheme={browsedTheme}
                  selectedKeys={selectedKeys}
                  selectedSearch={selectedSearch}
                  emptyTheme={emptyTheme}
                  bulkPending={bulkPending}
                  bulkError={bulkError}
                  changeMatching={changeMatching}
                  toggleEntry={toggleEntry}
                >
                  {view === "selected" && (
                    <SelectedBasicFamilies
                      selection={selection}
                      focusAfterClear={focusAfterClear}
                      editFamily={(family) => browseTheme("basic", family)}
                      clearFamily={basic.clearFamily}
                    />
                  )}
                </CollectionResults>
              )}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
