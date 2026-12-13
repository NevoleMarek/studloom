import { useInfiniteQuery } from "@tanstack/react-query";
import { useState, useRef, useMemo, useEffect, useCallback } from "react";
import { CATALOG_PAGE_SIZE, fetchPartCatalog } from "../lib/mosaic-api";
import type { CollectionKey } from "../lib/mosaic-types";
import type { SelectedEntry } from "./use-collection-selection";
import { useCatalogOffline } from "./use-catalog-offline";

export function useCollectionResults(
  view: "browse" | "selected",
  browsedTheme: CollectionKey,
  selection: SelectedEntry[],
  revision?: string,
) {
  const basicBrowse = view === "browse" && browsedTheme === "basic";
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedLimit, setSelectedLimit] = useState(CATALOG_PAGE_SIZE);
  useEffect(() => {
    if (query === debouncedQuery) return;
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
      setSelectedLimit(CATALOG_PAGE_SIZE);
    }, 300);
    return () => clearTimeout(timer);
  }, [query, debouncedQuery]);
  const catalog = useInfiniteQuery({
    queryKey: [
      "catalog",
      "theme-parts",
      revision,
      debouncedQuery,
      browsedTheme,
    ],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      fetchPartCatalog({
        query: debouncedQuery,
        offset: pageParam,
        collections: [browsedTheme],
      }),
    getNextPageParam: (last) => {
      const next = last.offset + last.entries.length;
      return last.entries.length && next < last.total ? next : undefined;
    },
    enabled: view === "browse" && !basicBrowse,
  });
  const offline = useCatalogOffline() || catalog.isPaused;
  const matchingSelection = useMemo(() => {
    const search = debouncedQuery.trim().toLocaleLowerCase();
    return selection.filter(
      (entry) =>
        entry.originScope !== "basic" &&
        (!search ||
          `${entry.part_id} ${entry.part_name} ${entry.color_name}`
            .toLocaleLowerCase()
            .includes(search)),
    );
  }, [selection, debouncedQuery]);
  const total =
    view === "selected"
      ? matchingSelection.length
      : (catalog.data?.pages[0]?.total ?? 0);
  const entries =
    view === "selected"
      ? matchingSelection.slice(0, selectedLimit)
      : (catalog.data?.pages.flatMap((page) => page.entries) ?? []);
  const loaded = view === "selected" || !!catalog.data;
  const pending =
    (view === "browse" && catalog.isLoading) || query !== debouncedQuery;
  const more =
    view === "selected" ? entries.length < total : catalog.hasNextPage;
  const moreRef = useRef<HTMLButtonElement>(null);
  const { fetchNextPage, isFetchingNextPage, isFetchNextPageError } = catalog;
  const loadMore = useCallback(() => {
    if (view === "selected") setSelectedLimit((n) => n + CATALOG_PAGE_SIZE);
    else void fetchNextPage({ cancelRefetch: false });
  }, [view, fetchNextPage]);
  useEffect(() => {
    const button = moreRef.current;
    if (
      !button ||
      !more ||
      (view === "browse" && offline) ||
      pending ||
      (view === "browse" && (isFetchingNextPage || isFetchNextPageError)) ||
      typeof IntersectionObserver === "undefined"
    )
      return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) loadMore();
      },
      { rootMargin: "100px" },
    );
    observer.observe(button);
    return () => observer.disconnect();
  }, [
    offline,
    loadMore,
    more,
    pending,
    view,
    basicBrowse,
    isFetchingNextPage,
    isFetchNextPageError,
    entries.length,
  ]);
  return {
    query,
    setQuery,
    debouncedQuery,
    setSelectedLimit,
    catalog,
    offline,
    matchingSelection,
    total,
    entries,
    loaded,
    pending,
    more,
    moreRef,
    loadMore,
    isFetchingNextPage,
    isFetchNextPageError,
  };
}
