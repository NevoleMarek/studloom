import type { ReactNode, RefObject } from "react";
import type { CollectionKey, TileCatalogEntry } from "../lib/mosaic-types";
import { CATALOG_PAGE_SIZE } from "../lib/mosaic-api";
import { CatalogGrid } from "./catalog-grid";
import type { useCollectionResults } from "./use-collection-results";
type Props = {
  results: ReturnType<typeof useCollectionResults>;
  view: "browse" | "selected";
  browsedTheme: CollectionKey;
  selectedKeys: Set<string>;
  selectedSearch: RefObject<HTMLInputElement | null>;
  emptyTheme: boolean;
  bulkPending: boolean;
  bulkError: string | null;
  changeMatching: (select: boolean) => Promise<void>;
  toggleEntry: (entry: TileCatalogEntry, value: boolean) => void;
  children: ReactNode;
};
export function CollectionResults({
  results,
  view,
  browsedTheme,
  selectedKeys,
  selectedSearch,
  emptyTheme,
  bulkPending,
  bulkError,
  changeMatching,
  toggleEntry,
  children,
}: Props) {
  const {
    query,
    setQuery,
    debouncedQuery,
    setSelectedLimit,
    catalog,
    offline,
    total,
    entries,
    loaded,
    pending,
    more,
    moreRef,
    loadMore,
    isFetchingNextPage,
    isFetchNextPageError,
  } = results;
  return (
    <>
      <div className="collections-controls">
        <div className="collection-filters">
          <label className="field-label part-search">
            Search parts and colors
            <input
              ref={selectedSearch}
              type="search"
              enterKeyHint="done"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="field"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setSelectedLimit(CATALOG_PAGE_SIZE);
              }}
            />
          </label>
        </div>
        <div className="catalog-actions">
          <button
            type="button"
            className="button secondary"
            disabled={
              pending ||
              bulkPending ||
              !loaded ||
              (view === "browse" && offline)
            }
            onClick={() => void changeMatching(false)}
          >
            Clear matching
          </button>
          {view === "browse" && (
            <button
              type="button"
              className="button secondary"
              disabled={
                pending ||
                bulkPending ||
                !loaded ||
                (view === "browse" && offline)
              }
              onClick={() => void changeMatching(true)}
            >
              Select All
            </button>
          )}
        </div>

        {bulkPending && <p role="status">Updating matching pieces…</p>}
        {bulkError && (
          <p role="alert" className="error-text">
            {bulkError}
          </p>
        )}
        {view === "browse" &&
          catalog.isError &&
          !catalog.isFetchNextPageError && (
            <div role="alert" className="error-text">
              Could not load the catalog.{" "}
              <button
                type="button"
                className="button secondary"
                onClick={() => void catalog.refetch()}
              >
                Retry catalog
              </button>
            </div>
          )}
      </div>
      <div className="collections-results">
        {view === "browse" && offline && (
          <p role="status">
            {loaded ? "Showing cached pieces." : "Catalog offline."} Reconnect
            to load pieces.
          </p>
        )}
        {children}
        <p role="status" className="secondary-text">
          {pending
            ? "Loading catalog…"
            : loaded &&
              (total
                ? `1–${entries.length} of ${total} part/color combinations`
                : emptyTheme
                  ? "No generation-ready combinations are available in this theme. Browse another theme."
                  : "No matching combinations.")}
        </p>
        {pending ? (
          <div className="collection-grid" aria-hidden="true">
            {Array.from({ length: 6 }, (_, index) => (
              <div className="catalog-skeleton" key={index} />
            ))}
          </div>
        ) : (
          loaded && (
            <>
              {!total && query && (
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => {
                    setQuery("");
                    setSelectedLimit(CATALOG_PAGE_SIZE);
                  }}
                >
                  Clear filters
                </button>
              )}
              <CatalogGrid
                key={JSON.stringify([view, browsedTheme, debouncedQuery])}
                entries={entries}
                selectedKeys={selectedKeys}
                total={total}
                removalFallback={
                  view === "selected" ? selectedSearch : undefined
                }
                onToggle={toggleEntry}
              />
            </>
          )
        )}
        {more && !pending && (
          <button
            ref={moreRef}
            type="button"
            className="button secondary"
            disabled={view === "browse" && (isFetchingNextPage || offline)}
            onClick={loadMore}
          >
            {view === "browse" && isFetchingNextPage
              ? "Loading pieces…"
              : "Load more pieces"}
          </button>
        )}
        {view === "browse" && isFetchNextPageError && (
          <p role="alert">Could not load more pieces. Try again.</p>
        )}
      </div>
    </>
  );
}
