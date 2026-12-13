import * as Dialog from "@radix-ui/react-dialog";
import {
  type RefObject,
  memo,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import type { TileCatalogEntry } from "../lib/mosaic-types";
import { entryKey, isReady } from "./basic-selection";
import { PieceShape } from "./piece-shape";

export function CatalogGrid({
  entries,
  selectedKeys,
  removalFallback,
  total,
  onToggle,
}: {
  entries: TileCatalogEntry[];
  selectedKeys: Set<string>;
  removalFallback?: RefObject<HTMLInputElement | null>;
  total: number;
  onToggle: (entry: TileCatalogEntry, value: boolean) => void;
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState({ columns: 1, start: 0, end: 24 });
  const focusAfterRemoval = useRef<string | null | undefined>(undefined);
  const [focused, setFocused] = useState<string>();
  useLayoutEffect(() => {
    const grid = gridRef.current!;
    const dialog = grid.closest<HTMLElement>('[role="dialog"]')!;
    let scroller = grid.parentElement!;
    let columns = 1;
    let stride = 1;

    function updateWindow() {
      if (!grid.clientWidth || !scroller.clientHeight) return;
      const top =
        scroller.getBoundingClientRect().top - grid.getBoundingClientRect().top;
      const start = Math.max(0, Math.floor(top / stride) - 1) * columns;
      const end =
        Math.max(0, Math.ceil((top + scroller.clientHeight) / stride) + 1) *
        columns;
      setRange((old) =>
        old.columns === columns && old.start === start && old.end === end
          ? old
          : { columns, start, end },
      );
    }

    function measure() {
      // The results, tiles, or drawer body owns scrolling at different breakpoints.
      scroller = grid.parentElement!;
      while (
        scroller !== dialog &&
        !/auto|scroll/.test(getComputedStyle(scroller).overflowY)
      )
        scroller = scroller.parentElement!;
      const style = getComputedStyle(grid);
      const gap = parseFloat(style.rowGap);
      if (!grid.clientWidth || !Number.isFinite(gap)) return;
      columns = Math.max(1, Math.floor((grid.clientWidth + gap) / (132 + gap)));
      stride = parseFloat(style.gridAutoRows) + gap;
      updateWindow();
    }
    measure();
    if (scroller.getBoundingClientRect().top > grid.getBoundingClientRect().top)
      scroller.scrollTop = 0;
    updateWindow();
    const observer = new ResizeObserver(measure);
    // Summaries and the mobile hierarchy can move the grid within a stationary scroller.
    for (
      let node: HTMLElement | null = grid;
      node && node !== dialog;
      node = node.parentElement
    ) {
      observer.observe(node);
      for (
        let sibling = node.previousElementSibling;
        sibling;
        sibling = sibling.previousElementSibling
      )
        observer.observe(sibling);
    }
    dialog.addEventListener("scroll", updateWindow, true);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      dialog.removeEventListener("scroll", updateWindow, true);
      window.removeEventListener("resize", measure);
    };
  }, []);

  useLayoutEffect(() => {
    const key = focusAfterRemoval.current;
    if (key === undefined) return;
    focusAfterRemoval.current = undefined;
    const index = entries.findIndex((entry) => entryKey(entry) === key);
    const checkbox = gridRef.current?.querySelector<HTMLInputElement>(
      `[data-catalog-index="${index}"] input`,
    );
    (checkbox ?? removalFallback?.current)?.focus();
  }, [entries, removalFallback]);

  // Every card has an inspectable Details button, including unavailable pairs.
  const focusedIndex = useMemo(
    () =>
      focused ? entries.findIndex((entry) => entryKey(entry) === focused) : -1,
    [entries, focused],
  );
  const mounted = new Set([0, entries.length - 1, focusedIndex]);
  for (
    let index = range.start;
    index < Math.min(entries.length, range.end);
    index++
  )
    mounted.add(index);
  return (
    <div
      ref={gridRef}
      className="collection-grid"
      style={{
        gridTemplateColumns: `repeat(${range.columns}, minmax(0, 1fr))`,
      }}
      onFocus={(event) => {
        const card = event.target.closest("article");
        if (card) setFocused(card.dataset.catalogKey);
      }}
      onBlur={(event) => {
        if (
          !event.currentTarget.contains(event.relatedTarget) &&
          !(
            event.relatedTarget instanceof Element &&
            event.relatedTarget.closest(".catalog-detail-dialog")
          )
        )
          setFocused(undefined);
      }}
      onChangeCapture={(event) => {
        if (
          !removalFallback ||
          !(event.target instanceof HTMLInputElement) ||
          event.target.checked
        )
          return;
        const index = Number(
          event.target.closest("article")?.dataset.catalogIndex,
        );
        const neighbor = entries[index + 1] ?? entries[index - 1];
        const key = neighbor ? entryKey(neighbor) : undefined;
        focusAfterRemoval.current = key ?? null;
        setFocused(key);
      }}
      onKeyDown={(event) => {
        if (
          event.key !== "Tab" ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey
        )
          return;
        const step = event.shiftKey ? -1 : 1;
        const index = Number(
          (event.target as HTMLElement).closest("article")?.dataset
            .catalogIndex,
        );
        const target = event.target as HTMLElement;
        const card = target.closest("article");
        if (!card || !event.currentTarget.contains(target)) return;
        // Allow native navigation between a card’s checkbox and its details button.
        if (
          (step === 1 && target.matches("input")) ||
          (step === -1 &&
            target.matches("button") &&
            card.querySelector("input:enabled"))
        )
          return;
        const next = index + step;
        if (next < 0 || next >= entries.length) return;
        const selector = `[data-catalog-index="${next}"]`;
        if (!gridRef.current?.querySelector(selector)) {
          event.preventDefault();
          flushSync(() => setFocused(entryKey(entries[next])));
          const neighbor = gridRef.current?.querySelector(selector);
          const control =
            step === -1
              ? neighbor?.querySelector("button")
              : neighbor?.querySelector("input:enabled,button");
          (control as HTMLElement | null)?.focus();
        }
      }}
    >
      {Array.from(mounted)
        .filter((index) => entries[index])
        .sort((a, b) => a - b)
        .map((index) => (
          <CatalogCard
            key={entryKey(entries[index])}
            entry={entries[index]}
            index={index}
            columns={range.columns}
            total={total}
            checked={selectedKeys.has(entryKey(entries[index]))}
            onToggle={onToggle}
          />
        ))}
    </div>
  );
}

function printedDisplayName(partName: string) {
  const artworkName = partName.match(
    /^(?:Tile|Plate|Brick) \d+(?:\.\d+)? x \d+(?:\.\d+)? with (.+)$/,
  )?.[1];
  return artworkName?.replace(/ (?:Print|Pattern)$/, "") || partName;
}

const CatalogCard = memo(function CatalogCard({
  entry,
  index,
  columns,
  total,
  checked,
  onToggle,
}: {
  entry: TileCatalogEntry;
  index: number;
  columns: number;
  total: number;
  checked: boolean;
  onToggle: (entry: TileCatalogEntry, value: boolean) => void;
}) {
  const ready = isReady(entry);
  const metadataId = useId();
  const validColor = /^[\da-f]{6}$/i.test(entry.rgb ?? "");
  const printed = Boolean(entry.artwork || entry.decorated);
  const [width, height] = entry.artwork
    ? [entry.artwork.width, entry.artwork.height]
    : (entry.dimensions_studs ?? [1, 1]);
  const identity = `${entry.part_name} · ${entry.color_name} (${entryKey(entry)})`;
  const metadata = [
    ready ? "Generation-ready" : "Unavailable",
    entry.placement_reason,
    !validColor && "Color RGB unknown or invalid.",
    `Geometry: ${entry.geometry_status}`,
    entry.geometry_reason,
    entry.dimensions_studs && `${entry.dimensions_studs.join(" × ")} studs`,
    entry.height_ldu != null && `${entry.height_ldu} LDU high`,
    entry.artwork && `Artwork: ${entry.artwork.license}`,
    ...(entry.artwork?.sources.map(
      (source) => `${source.path} · ${source.author} · ${source.license}`,
    ) ?? []),
    !entry.artwork &&
      entry.artwork_reason &&
      `Artwork unavailable: ${entry.artwork_reason}`,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <article
      className={`catalog-card ${checked ? "selected" : ""}`}
      data-catalog-key={entryKey(entry)}
      data-catalog-index={index}
      aria-posinset={index + 1}
      aria-setsize={total}
      style={{
        gridRow: Math.floor(index / columns) + 1,
        gridColumn: (index % columns) + 1,
      }}
      title={`${identity}\n${metadata}`}
    >
      <label className="catalog-choice">
        <input
          type="checkbox"
          checked={checked}
          disabled={!ready && !checked}
          aria-label={identity}
          aria-describedby={metadataId}
          onChange={(event) => onToggle(entry, event.target.checked)}
        />
        <span className="catalog-card-content">
          <span className="catalog-preview" aria-hidden="true">
            {(entry.artwork || validColor) && (
              <span
                className="catalog-artwork"
                style={{
                  width: `min(100%, ${(120 * width) / height}px)`,
                  aspectRatio: `${width} / ${height}`,
                }}
              >
                <PieceShape entry={entry} width={width} height={height} />
              </span>
            )}
          </span>
          <span className="catalog-name">
            {printed ? printedDisplayName(entry.part_name) : entry.color_name}
          </span>
          {entry.dimensions_studs && (
            <span className="secondary-text block">
              {entry.dimensions_studs.join(" × ")} studs
            </span>
          )}
          <span className="secondary-text catalog-availability">
            {!ready && "Unavailable"}
          </span>
        </span>
      </label>
      <Dialog.Root>
        <Dialog.Trigger
          type="button"
          className="button secondary"
          aria-label={`Details for part ${entry.part_id}, ${entry.color_name} (color ${entry.color_id})`}
        >
          Details
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="catalog-detail-backdrop" />
          <Dialog.Content
            className="piece-dialog catalog-detail-dialog flex flex-col gap-3"
            aria-describedby={undefined}
          >
            <Dialog.Title>{identity}</Dialog.Title>
            <p>{metadata}</p>
            <Dialog.Close className="button secondary">
              Close details
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <span id={metadataId} className="sr-only">
        {metadata}
      </span>
    </article>
  );
});
