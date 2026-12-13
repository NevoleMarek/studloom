import { PALETTE_REVISION } from "@lego-art/shared";
import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { CATALOG_PAGE_SIZE, fetchPartCatalog } from "../lib/mosaic-api";
import {
  isExtraPieceEligible,
  MAX_EXTRA_QUANTITY,
  type CollectionKey,
  type ExtraPiece,
  type TileCatalogEntry,
} from "../lib/mosaic-types";
import { entryKey } from "./basic-selection";
import { PieceLabel } from "./extra-piece-label";
import { ExtraPages } from "./extra-piece-pages";
import styles from "./extra-pieces-panel.module.css";

const scopes: Record<string, CollectionKey[]> = {
  All: ["basic", "printed"],
  Basic: ["basic"],
  Printed: ["printed"],
};

export function PiecePicker({
  availableEntries,
  onAdd,
  extras,
}: {
  availableEntries: TileCatalogEntry[];
  onAdd: (entry: TileCatalogEntry) => void;
  extras: ExtraPiece[];
}) {
  const [scope, setScope] = useState("All");
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [term, setTerm] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const searching = query.trim() !== term;
  useEffect(() => {
    if (!searching) return;
    const timer = setTimeout(() => {
      setTerm(query.trim());
      setOffset(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [query, searching]);
  const catalog = useQuery({
    queryKey: ["extra-piece-catalog", PALETTE_REVISION, scope, term, offset],
    queryFn: () =>
      fetchPartCatalog({
        collections: scopes[scope],
        query: term,
        offset,
      }),
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[2] === scope && previousQuery.queryKey[3] === term
        ? previous
        : undefined,
    retry: false,
    networkMode: "always",
  });
  const needle = term.toLowerCase();
  const localMatches =
    catalog.isError && !catalog.data
      ? availableEntries.filter((entry) => {
          const printed = !!(entry.artwork || entry.decorated);
          return (
            isExtraPieceEligible(entry) &&
            (scope === "All" || printed === (scope === "Printed")) &&
            [entry.part_id, entry.part_name, entry.color_name].some((value) =>
              value.toLowerCase().includes(needle),
            )
          );
        })
      : [];
  const limit = catalog.data?.limit ?? CATALOG_PAGE_SIZE;
  const total = catalog.data?.total ?? localMatches.length;
  const pageOffset = Math.min(
    catalog.data?.offset ?? offset,
    Math.max(0, Math.floor((total - 1) / limit) * limit),
  );
  const ready =
    catalog.data?.entries.filter(isExtraPieceEligible) ??
    localMatches.slice(pageOffset, pageOffset + limit);
  const full = new Set(
    extras
      .filter((item) => item.quantity >= MAX_EXTRA_QUANTITY)
      .map((item) => entryKey(item.entry)),
  );
  return (
    <Dialog.Content
      className={`piece-dialog ${styles.dialog}`}
      aria-describedby={undefined}
    >
      <header className={styles.header}>
        <Dialog.Title>Add extra piece</Dialog.Title>
        <Dialog.Close className="button secondary">Close</Dialog.Close>
      </header>
      <label className="field-label">
        Search catalog
        <input
          className="field"
          type="search"
          ref={search}
          enterKeyHint="search"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              setTerm(query.trim());
              if (searching) setOffset(0);
              event.currentTarget.blur();
            }
          }}
          placeholder="Part number, name or color"
          value={query}
          maxLength={200}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div
        className="radio-segments"
        aria-label="Piece collection"
        role="group"
      >
        {Object.keys(scopes).map((key) => (
          <button
            type="button"
            key={key}
            aria-pressed={scope === key}
            className={scope === key ? "selected" : undefined}
            onClick={() => {
              setScope(key);
              setTerm(query.trim());
              setOffset(0);
            }}
          >
            {key}
          </button>
        ))}
      </div>
      {catalog.isError && (
        <div className={styles.header} role="status">
          <span className="secondary-text">
            {catalog.data
              ? "Catalog unavailable. Showing cached results. Reconnect and retry to refresh."
              : "Catalog unavailable. Showing pieces from this project. Reconnect and retry for the full catalog."}
          </span>
          <button
            type="button"
            className="button secondary"
            onClick={() => void catalog.refetch()}
          >
            Retry
          </button>
        </div>
      )}
      <div className={styles.resultArea} key={`${scope}:${term}:${offset}`}>
        <ul className={styles.results} aria-label="Catalog results">
          {!catalog.isPlaceholderData &&
            ready.map((entry) => (
              <li key={entryKey(entry)}>
                <button
                  type="button"
                  className={styles.result}
                  disabled={searching || full.has(entryKey(entry))}
                  onClick={() => onAdd(entry)}
                >
                  <PieceLabel entry={entry} />
                  <span aria-hidden="true">+</span>
                </button>
              </li>
            ))}
        </ul>
        {catalog.isPending || catalog.isPlaceholderData || searching ? (
          <p role="status">Loading catalog…</p>
        ) : (
          !ready.length && (
            <>
              <p role="status">No matching pieces.</p>
              {(query || scope !== "All") && (
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => {
                    setQuery("");
                    setTerm("");
                    setScope("All");
                    setOffset(0);
                    search.current?.focus();
                  }}
                >
                  Clear search and filters
                </button>
              )}
            </>
          )
        )}
      </div>
      <ExtraPages
        label="Catalog pages"
        offset={pageOffset}
        total={total}
        limit={limit}
        onPage={setOffset}
        busy={searching || catalog.isPlaceholderData}
      />
    </Dialog.Content>
  );
}
