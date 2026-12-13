import type {
  BrickFamily,
  CollectionKey,
  ThemeCatalogResponse,
} from "../lib/mosaic-types";
import { BRICK_FAMILIES } from "./basic-selection";
import type { SelectedEntry } from "./use-collection-selection";
type SummaryProps = {
  selection: SelectedEntry[];
  focusAfterClear: (button: HTMLButtonElement, selector: string) => void;
};
export function SelectedOrigins({
  selection,
  focusAfterClear,
  originNames,
  themes,
  clearOrigin,
}: SummaryProps & {
  originNames?: Partial<Record<CollectionKey, string>>;
  themes?: ThemeCatalogResponse;
  clearOrigin: (origin: CollectionKey) => void;
}) {
  const origins = [...new Set(selection.map((entry) => entry.originScope))];
  if (!origins.length) return null;
  return (
    <div className="selected-origins" aria-label="Collections you picked from">
      <p className="field-label">Collections you picked from</p>
      <div className="origin-chips">
        {origins.map((origin) => {
          const label =
            origin === "basic"
              ? "Basic"
              : (originNames?.[origin] ??
                themes?.entries.find(
                  (theme) => `theme:${theme.theme_id}` === origin,
                )?.path ??
                origin);
          const count = selection.filter(
            (entry) => entry.originScope === origin,
          ).length;
          return (
            <button
              type="button"
              className="button secondary"
              key={origin}
              aria-label={`Clear picks from ${label}`}
              onClick={(event) => {
                focusAfterClear(event.currentTarget, ".origin-chips button");
                clearOrigin(origin);
              }}
            >
              {label} · {count} ×
            </button>
          );
        })}
      </div>
      <p className="secondary-text">
        Clear a collection to remove all pieces you picked from it, across
        filters and pages. Shared pieces belong to the collection where you
        first picked them.
      </p>
    </div>
  );
}
export function SelectedBasicFamilies({
  selection,
  focusAfterClear,
  editFamily,
  clearFamily,
}: SummaryProps & {
  editFamily: (family: BrickFamily) => void;
  clearFamily: (family: BrickFamily) => void;
}) {
  if (!selection.some((entry) => entry.originScope === "basic")) return null;
  return (
    <section className="basic-summaries" aria-label="Selected Basic families">
      {BRICK_FAMILIES.map((family) => {
        const count = selection.filter(
          (entry) =>
            entry.originScope === "basic" && entry.brick_family === family.key,
        ).length;
        if (!count) return null;
        return (
          <div
            key={family.key}
            className="basic-summary"
            aria-label={`${family.label} selected pieces`}
          >
            <span>
              <strong>{family.label}</strong> · {count} part/color combinations
            </span>
            <button
              type="button"
              className="button secondary"
              onClick={() => editFamily(family.key)}
            >
              Edit {family.label}
            </button>
            <button
              type="button"
              className="button secondary"
              data-clear-family
              onClick={(event) => {
                focusAfterClear(event.currentTarget, "[data-clear-family]");
                clearFamily(family.key);
              }}
            >
              Clear {family.label}
            </button>
          </div>
        );
      })}
    </section>
  );
}
