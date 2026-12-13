import { EditorToolbar } from "./editor-toolbar";
import { useMemo, useState, type ReactNode } from "react";
import type {
  ExtraPiece,
  MosaicPlacement,
  TileCatalogEntry,
} from "../lib/mosaic-types";
import { PieceArtwork } from "./piece-artwork";

const PAGE_SIZE = 50;
const partOrder = new Intl.Collator("en", { numeric: true });

type Props = {
  placements: MosaicPlacement[];
  extras?: ExtraPiece[];
  catalogByKey: Map<string, TileCatalogEntry>;
};

function summarizeInventory(
  { placements, extras = [], catalogByKey }: Props,
  sortByColor: boolean,
) {
  const quantities = new Map<
    string,
    {
      partId: string;
      colorId: number;
      quantity: number;
      extra: number;
      entry?: TileCatalogEntry;
    }
  >();
  function add(
    partId: string,
    colorId: number,
    quantity: number,
    extraEntry?: TileCatalogEntry,
  ) {
    const key = `${partId}:${colorId}`;
    const row = quantities.get(key) ?? {
      partId,
      colorId,
      quantity: 0,
      extra: 0,
      entry: catalogByKey.get(key) ?? extraEntry,
    };
    row.quantity += quantity;
    if (extraEntry) {
      row.extra += quantity;
      row.entry ??= extraEntry;
    }
    quantities.set(key, row);
  }
  for (const placement of placements) add(placement.p, placement.c, 1);
  for (const { entry, quantity } of extras)
    add(entry.part_id, entry.color_id, quantity, entry);
  const total =
    placements.length + extras.reduce((sum, row) => sum + row.quantity, 0);
  const rows = [...quantities.entries()];
  const colorNames = new Map<number, string>();
  if (sortByColor) {
    for (const [, row] of rows) {
      const name = row.entry?.color_name?.trim();
      if (name) colorNames.set(row.colorId, name);
    }
  }
  rows.sort(([, a], [, b]) => {
    if (!sortByColor)
      return partOrder.compare(a.partId, b.partId) || a.colorId - b.colorId;
    const nameA = colorNames.get(a.colorId);
    const nameB = colorNames.get(b.colorId);
    return (
      Number(!nameA) - Number(!nameB) ||
      partOrder.compare(nameA ?? "", nameB ?? "") ||
      a.colorId - b.colorId ||
      partOrder.compare(
        a.entry?.part_name ?? a.partId,
        b.entry?.part_name ?? b.partId,
      ) ||
      partOrder.compare(a.partId, b.partId) ||
      a.partId.localeCompare(b.partId, "en")
    );
  });
  return { rows, total, colorNames };
}

export function MosaicPartsList({
  actions,
  emptyState,
  active = true,
  placements,
  extras,
  catalogByKey,
}: Props & {
  actions?: ReactNode;
  emptyState?: ReactNode;
  active?: boolean;
}) {
  const [sortByColor, setSortByColor] = useState(false);
  const [page, setPage] = useState(0);
  const inventory = useMemo(
    () =>
      active && !emptyState
        ? summarizeInventory({ placements, extras, catalogByKey }, sortByColor)
        : null,
    [placements, extras, catalogByKey, sortByColor, active, emptyState],
  );
  const controls = (
    <EditorToolbar label="Buying list controls">
      <label className="check-row">
        <input
          type="checkbox"
          disabled={!!emptyState}
          checked={sortByColor}
          onChange={(event) => {
            setSortByColor(event.target.checked);
            setPage(0);
          }}
        />
        Sort by color
      </label>
      {actions}
    </EditorToolbar>
  );
  if (!inventory)
    return (
      <>
        {controls}
        {emptyState}
      </>
    );
  const { rows, total, colorNames } = inventory;
  const lastPage = Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1);
  const currentPage = Math.min(page, lastPage);
  const offset = currentPage * PAGE_SIZE;
  const visible = rows.slice(offset, offset + PAGE_SIZE);
  function artwork(entry?: TileCatalogEntry) {
    return (
      <span
        className="bom-artwork"
        aria-hidden="true"
        style={{
          backgroundColor: /^[\da-f]{6}$/i.test(entry?.rgb ?? "")
            ? `#${entry!.rgb}`
            : undefined,
        }}
      >
        {entry && <PieceArtwork entry={entry} />}
      </span>
    );
  }
  return (
    <>
      {controls}
      <div className="buying-list">
        {lastPage > 0 && (
          <nav className="pagination" aria-label="Buying list pages">
            <button
              type="button"
              className="button secondary"
              aria-disabled={currentPage === 0}
              onClick={() => setPage(Math.max(0, currentPage - 1))}
            >
              Previous
            </button>
            <span role="status">
              {offset + 1}–{offset + visible.length} of {rows.length}
            </span>
            <button
              type="button"
              className="button secondary"
              aria-disabled={currentPage === lastPage}
              onClick={() => setPage(Math.min(lastPage, currentPage + 1))}
            >
              Next
            </button>
          </nav>
        )}
        <table className="bom-table">
          <caption className="sr-only">Parts list</caption>
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Artwork</span>
              </th>
              <th scope="col">Part number</th>
              <th scope="col">Part</th>
              <th scope="col">Color</th>
              <th scope="col" className="quantity">
                Quantity
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.map(([key, row]) => {
              const entry = row.entry;
              const colorName = sortByColor
                ? colorNames.get(row.colorId)
                : entry?.color_name;
              return (
                <tr key={key}>
                  <td>{artwork(entry)}</td>
                  <th scope="row" className="part-id">
                    {row.partId}
                  </th>
                  <td>
                    {entry?.part_name ?? row.partId}
                    {row.extra > 0 && (
                      <div className="secondary-text">
                        Includes {row.extra} extra
                      </div>
                    )}
                  </td>
                  <td>
                    {colorName ?? "Unknown color"} ({row.colorId})
                  </td>
                  <td className="quantity">{row.quantity}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={4}>
                Total pieces
              </th>
              <td className="quantity">{total}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}
