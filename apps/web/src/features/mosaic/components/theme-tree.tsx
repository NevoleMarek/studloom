import { PALETTE_REVISION } from "@lego-art/shared";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { fetchThemeCatalog } from "../lib/mosaic-api";
import type {
  BrickFamily,
  CollectionKey,
  ThemeCatalogResponse,
} from "../lib/mosaic-types";
import { useCatalogOffline } from "./use-catalog-offline";
import { BrickFamilyIcon } from "./brick-family-icon";
import { BRICK_FAMILIES } from "./basic-selection";

type Theme = ThemeCatalogResponse["entries"][number] & { family?: BrickFamily };
const themeKey = (theme: Theme): CollectionKey =>
  theme.theme_id < 0 ? "basic" : `theme:${theme.theme_id}`;
export function ThemeTree({
  activeTheme,
  activeFamily,
  families,
  onBrowse,
  searchRef,
}: {
  activeTheme: CollectionKey;
  activeFamily?: BrickFamily;
  families?: { key: BrickFamily; ready_count: number }[];
  onBrowse: (key: CollectionKey, family?: BrickFamily) => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
}) {
  const themes = useQuery({
    queryKey: ["catalog", "themes", PALETTE_REVISION],
    queryFn: fetchThemeCatalog,
  });
  const [query, setQuery] = useState("");
  const offline = useCatalogOffline() || themes.isPaused;
  const [expanded, setExpanded] = useState<Set<number>>(new Set([-1]));
  const [focused, setFocused] = useState<number | null>(null);
  const rowRefs = useRef(new Map<number, HTMLDivElement>());
  const nodes = themes.data?.entries;
  const { visible, children } = useMemo(() => {
    const all: Theme[] = [
      {
        theme_id: -1,
        name: "basic",
        path: "basic",
        parent_id: null,
        ready_count: 0,
      },
      ...BRICK_FAMILIES.map((family, index) => ({
        theme_id: -2 - index,
        name: family.label,
        path: `basic › ${family.label}`,
        parent_id: -1,
        ready_count:
          families?.find((item) => item.key === family.key)?.ready_count ?? 0,
        family: family.key,
      })),
      ...(nodes ?? []),
    ];
    const byId = new Map(all.map((theme) => [theme.theme_id, theme]));
    const children = new Map<number | null, Theme[]>();
    for (const theme of all) {
      const parent =
        theme.parent_id !== theme.theme_id && byId.has(theme.parent_id!)
          ? theme.parent_id
          : null;
      children.set(parent, [...(children.get(parent) ?? []), theme]);
    }
    const matching = new Set<number>();
    if (query.trim())
      for (const theme of all)
        if (
          `${theme.path} ${theme.name} ${theme.theme_id}`
            .toLocaleLowerCase()
            .includes(query.trim().toLocaleLowerCase())
        ) {
          let current: Theme | undefined = theme;
          const visited = new Set<number>();
          while (current && !visited.has(current.theme_id)) {
            visited.add(current.theme_id);
            matching.add(current.theme_id);
            current = byId.get(current.parent_id!);
          }
        }
    const visible: { theme: Theme; level: number }[] = [];
    const visit = (parent: number | null, level: number) => {
      for (const theme of children.get(parent) ?? []) {
        if (query.trim() && !matching.has(theme.theme_id)) continue;
        visible.push({ theme, level });
        if (query.trim() || expanded.has(theme.theme_id))
          visit(theme.theme_id, level + 1);
      }
    };
    visit(null, 1);
    return { visible, children };
  }, [nodes, expanded, query, families]);
  const activeId = visible.some(({ theme }) => theme.theme_id === focused)
    ? focused
    : visible[0]?.theme.theme_id;
  function focus(id: number | undefined) {
    if (id == null) return;
    setFocused(id);
    rowRefs.current.get(id)?.focus();
    rowRefs.current.get(id)?.scrollIntoView?.({ block: "nearest" });
  }
  function toggleExpanded(id: number) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function keys(
    event: KeyboardEvent,
    theme: Theme,
    index: number,
    open: boolean,
  ) {
    let handled = true;
    if (event.key === "ArrowDown") focus(visible[index + 1]?.theme.theme_id);
    else if (event.key === "ArrowUp") focus(visible[index - 1]?.theme.theme_id);
    else if (event.key === "Home") focus(visible[0]?.theme.theme_id);
    else if (event.key === "End") focus(visible.at(-1)?.theme.theme_id);
    else if (event.key === "ArrowRight") {
      if (children.has(theme.theme_id)) {
        if (!open) toggleExpanded(theme.theme_id);
        else focus(visible[index + 1]?.theme.theme_id);
      }
    } else if (event.key === "ArrowLeft") {
      if (open && !query.trim()) toggleExpanded(theme.theme_id);
      else focus(theme.parent_id ?? undefined);
    } else if (event.key === " " || event.key === "Enter") {
      onBrowse(themeKey(theme), theme.family);
    } else handled = false;
    if (handled) event.preventDefault();
  }
  return (
    <>
      <label className="field-label theme-search">
        Search theme collections
        <input
          ref={searchRef}
          type="search"
          enterKeyHint="done"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="field"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {offline && (
        <p role="status">
          {themes.data ? "Showing cached themes." : "Theme catalog offline."}{" "}
          Reconnect to load themes.
        </p>
      )}
      {themes.isLoading && <p role="status">Loading theme collections…</p>}
      {themes.isError && (
        <p role="alert">
          Could not load theme collections.{" "}
          <button
            type="button"
            className="button secondary"
            onClick={() => void themes.refetch()}
          >
            Retry themes
          </button>
        </p>
      )}
      {themes.data && query.trim() && !visible.length && (
        <div>
          <p role="status">No matching themes.</p>
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              setQuery("");
              searchRef.current?.focus();
            }}
          >
            Clear theme search
          </button>
        </div>
      )}
      <div role="tree" aria-label="Theme collections" className="theme-tree">
        {visible.map(({ theme, level }, index) => {
          const branch = children.has(theme.theme_id);
          const open =
            branch && (!!query.trim() || expanded.has(theme.theme_id));
          return (
            <div
              role="treeitem"
              aria-label={
                theme.theme_id < 0
                  ? theme.name
                  : `${theme.path} (theme ${theme.theme_id})`
              }
              aria-level={level}
              aria-expanded={branch ? open : undefined}
              aria-selected={
                activeTheme === themeKey(theme) && activeFamily === theme.family
              }
              tabIndex={activeId === theme.theme_id ? 0 : -1}
              key={theme.theme_id}
              ref={(node) => {
                if (node) rowRefs.current.set(theme.theme_id, node);
                else rowRefs.current.delete(theme.theme_id);
              }}
              onFocus={() => setFocused(theme.theme_id)}
              onKeyDown={(event) => keys(event, theme, index, open)}
              style={{ paddingInlineStart: `${(level - 1) * 24}px` }}
              className="theme-row"
            >
              {branch ? (
                <button
                  type="button"
                  tabIndex={-1}
                  className="tree-disclosure"
                  aria-label={`${open ? "Collapse" : "Expand"} ${theme.path}`}
                  onClick={() => {
                    focus(theme.theme_id);
                    toggleExpanded(theme.theme_id);
                  }}
                >
                  {open ? "⌄" : "›"}
                </button>
              ) : !theme.family ? (
                <span className="tree-leaf" />
              ) : null}
              <button
                type="button"
                className={
                  theme.family ? "theme-browse family-browse" : "theme-browse"
                }
                title={theme.path}
                tabIndex={-1}
                onClick={() => {
                  focus(theme.theme_id);
                  onBrowse(themeKey(theme), theme.family);
                }}
              >
                {theme.family && <BrickFamilyIcon family={theme.family} />}
                <span>
                  {theme.name}
                  {(theme.theme_id > 0 || (theme.family && families)) && (
                    <span className="secondary-text block">
                      {theme.ready_count} ready
                      {level === 1 && theme.parent_id !== null
                        ? ` · ${theme.path}`
                        : ""}
                    </span>
                  )}
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}
