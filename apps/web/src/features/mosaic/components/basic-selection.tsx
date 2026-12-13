import { useCollectionHistory } from "./use-collection-history";
import { useRef, useState, type RefObject } from "react";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { useCatalogOffline } from "./use-catalog-offline";
import { sortCatalogColors } from "../lib/color-order";
import { fetchAllCatalogParts } from "../lib/mosaic-api";
import type { BrickFamily, TileCatalogEntry } from "../lib/mosaic-types";
import type { SelectedEntry } from "./collections-explorer";

export const BRICK_FAMILIES: { key: BrickFamily; label: string }[] = [
  { key: "bricks", label: "Bricks" },
  { key: "round-bricks", label: "Round Bricks" },
  { key: "modified-bricks", label: "Modified Bricks" },
  { key: "plates", label: "Plates" },
  { key: "round-plates", label: "Round Plates" },
  { key: "modified-plates", label: "Modified Plates" },
  { key: "tiles", label: "Tiles" },
  { key: "round-tiles", label: "Round Tiles" },
  { key: "modified-tiles", label: "Modified Tiles" },
  { key: "slopes", label: "Slopes" },
  { key: "curved-slopes", label: "Curved Slopes" },
];
export const isReady = (entry: TileCatalogEntry) =>
  entry.placement_compatibility === "supported" &&
  /^[\da-f]{6}$/i.test(entry.rgb ?? "");
export const entryKey = (entry: TileCatalogEntry) =>
  `${entry.part_id}:${entry.color_id}`;
export function basicSize(entry: TileCatalogEntry) {
  return entry.dimensions_studs
    ? [...entry.dimensions_studs].sort((a, b) => a - b).join("x")
    : null;
}

function basicFamilyQuery(family: BrickFamily, revision?: string) {
  return queryOptions({
    queryKey: ["catalog", "basic-family", revision, family],
    // A new metadata revision gets its own copy. Reuse complete families
    // across switches and dialog unmounts within the same revision.
    staleTime: Infinity,
    queryFn: async () => {
      const entries = await fetchAllCatalogParts({
        collections: ["basic"],
        brickFamily: family,
        compatibility: "supported",
      });
      return entries.filter(
        (entry) =>
          isReady(entry) &&
          !entry.decorated &&
          !entry.artwork &&
          entry.brick_family === family &&
          basicSize(entry) !== null,
      );
    },
  });
}

type Preference = { sizes: string[]; colors: number[] | null };
const COLOR_GROUPS = [
  "Regular",
  "Light",
  "Medium",
  "Dark",
  "Translucent",
  "Metallic, chrome and pearl",
  "Glow in the dark",
  "Glitter and speckled",
] as const;

export function basicColorGroup(name: string): (typeof COLOR_GROUPS)[number] {
  // In the catalog's Rebrickable color names, Trans also occurs after
  // effect names (e.g. Opal Trans-Clear) and at the end of Glow In Dark Trans.
  if (/\btrans\b/i.test(name)) return "Translucent";
  if (/\b(glitter|speckle)\b/i.test(name)) return "Glitter and speckled";
  if (/\bglow in dark\b/i.test(name)) return "Glow in the dark";
  if (/\b(metallic|chrome|pearl)\b|^flat (silver|dark gold)$/i.test(name))
    return "Metallic, chrome and pearl";
  // For compound names like Medium Dark Pink, use the first shade modifier.
  const shade = name.match(/\b(light|medium|dark)\b/i)?.[0].toLowerCase();
  if (shade === "light") return "Light";
  if (shade === "medium") return "Medium";
  if (shade === "dark") return "Dark";
  return "Regular";
}

function defaultPreference(entries: TileCatalogEntry[]): Preference {
  return {
    sizes: [],
    colors: [
      ...new Set(
        entries
          .filter((entry) => {
            const group = basicColorGroup(entry.color_name);
            return group === "Regular" || group === "Glitter and speckled";
          })
          .map((entry) => entry.color_id),
      ),
    ],
  };
}
type Preferences = Partial<Record<BrickFamily, Preference>>;

export function useBasicSelection(
  onChange: (update: (current: SelectedEntry[]) => SelectedEntry[]) => void,
  selectionRevisionRef: RefObject<number>,
  initialPreferences: Preferences = {},
  selection: SelectedEntry[],
) {
  const [preferences, setPreferences] =
    useState<Preferences>(initialPreferences);
  const currentPreferences = useRef(preferences);
  const committedPreferences = useRef(preferences);
  const history = useCollectionHistory();
  function change(update: (entries: SelectedEntry[]) => SelectedEntry[]) {
    const next = update(selection);
    if (
      currentPreferences.current === committedPreferences.current &&
      next.length === selection.length &&
      next.every((entry, index) => entry === selection[index])
    )
      return;
    history.record({ selection, preferences: committedPreferences.current });
    committedPreferences.current = currentPreferences.current;
    onChange(() => next);
  }
  function travel(direction: "undo" | "redo") {
    const target = history.travel(direction, {
      selection,
      preferences: currentPreferences.current,
    });
    if (!target) return;
    save(target.preferences);
    committedPreferences.current = target.preferences;
    onChange(() => target.selection);
  }
  function save(next: Preferences) {
    currentPreferences.current = next;
    setPreferences(next);
    // Basic edits also cancel any older decorated collection bulk operation.
    selectionRevisionRef.current++;
  }
  return {
    preferences,
    replace(entries: SelectedEntry[], nextPreferences: Preferences) {
      save(nextPreferences);
      change(() => entries);
    },
    change,
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    travel,
    update(
      family: BrickFamily,
      entries: TileCatalogEntry[],
      patch: Partial<Preference>,
    ) {
      const preference = {
        ...(currentPreferences.current[family] ?? defaultPreference(entries)),
        ...patch,
      };
      save({ ...currentPreferences.current, [family]: preference });
      const wanted = entries.filter(
        (entry) =>
          preference.sizes.includes(basicSize(entry)!) &&
          (preference.colors === null ||
            preference.colors.includes(entry.color_id)),
      );
      const keys = new Set(wanted.map(entryKey));
      // Controls exist only after every page loads, so each update is synchronous
      // and atomic. A family load never changes picks or overwrites another edit.
      change((current) => {
        const kept = current.filter(
          (entry) =>
            entry.originScope !== "basic" ||
            entry.brick_family !== family ||
            keys.has(entryKey(entry)),
        );
        const selected = new Set(kept.map(entryKey));
        return [
          ...kept,
          ...wanted
            .filter((entry) => !selected.has(entryKey(entry)))
            .map((entry) => ({ ...entry, originScope: "basic" as const })),
        ];
      });
    },
    clearFamily(family: BrickFamily) {
      const next = { ...currentPreferences.current };
      if (next[family]) next[family] = { ...next[family], sizes: [] };
      save(next);
      change((current) =>
        current.filter(
          (entry) =>
            entry.originScope !== "basic" || entry.brick_family !== family,
        ),
      );
    },
    resetSizes() {
      save(
        Object.fromEntries(
          Object.entries(currentPreferences.current).map(
            ([family, preference]) => [family, { ...preference, sizes: [] }],
          ),
        ),
      );
    },
  };
}
export type BasicSelection = ReturnType<typeof useBasicSelection>;

export function BasicFamilyPicker({
  family,
  revision,
  basic,
}: {
  family: BrickFamily;
  revision?: string;
  basic: BasicSelection;
}) {
  const catalog = useQuery(basicFamilyQuery(family, revision));
  const offline = useCatalogOffline() || catalog.isPaused;
  const entries = catalog.data ?? [];
  const sizes = [...new Set(entries.map((entry) => basicSize(entry)!))].sort(
    (a, b) => a.localeCompare(b, undefined, { numeric: true }),
  );
  const colors = sortCatalogColors(
    new Map(entries.map((entry) => [entry.color_id, entry])).values(),
  );
  const preference = basic.preferences[family] ?? defaultPreference(colors);
  // A stored null preference historically meant every color, including Trans.
  const checkedColors = new Set(
    preference.colors ?? colors.map((entry) => entry.color_id),
  );
  function toggleColors(ids: number[], checked: boolean) {
    const next = new Set(checkedColors);
    for (const id of ids) {
      if (checked) next.add(id);
      else next.delete(id);
    }
    basic.update(family, entries, { colors: [...next] });
  }
  return (
    <div className="basic-picker">
      <h3>{BRICK_FAMILIES.find((item) => item.key === family)?.label}</h3>
      <p className="secondary-text">
        Choose sizes and colors. Each checked size includes the available parts
        in your checked colors.
      </p>
      {offline && (
        <p role="status">
          {catalog.data
            ? "Showing cached family sizes and colors."
            : "Family catalog offline."}{" "}
          Reconnect to load sizes and colors.
        </p>
      )}
      {catalog.isLoading && (
        <p role="status">Loading family sizes and colors…</p>
      )}
      {catalog.isError && (
        <p role="alert" className="error-text">
          Could not load this family.{" "}
          <button
            type="button"
            className="button secondary"
            onClick={() => void catalog.refetch()}
          >
            Retry family
          </button>
        </p>
      )}
      {catalog.data &&
        (!entries.length ? (
          <p>No generation-ready combinations are available in this family.</p>
        ) : (
          <>
            <fieldset className="basic-options">
              <legend className="field-label">Sizes</legend>
              <div className="basic-size-options">
                {sizes.map((size) => (
                  <label key={size} className="basic-option">
                    <input
                      type="checkbox"
                      checked={preference.sizes.includes(size)}
                      onChange={(event) =>
                        basic.update(family, entries, {
                          sizes: event.target.checked
                            ? [...preference.sizes, size]
                            : preference.sizes.filter((item) => item !== size),
                        })
                      }
                    />
                    {size.replace("x", " × ")}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="basic-options">
              <legend className="field-label">Colors</legend>
              {COLOR_GROUPS.map((group) => {
                const members = colors.filter(
                  (color) => basicColorGroup(color.color_name) === group,
                );
                if (!members.length) return null;
                const ids = members.map((color) => color.color_id);
                const checked = ids.filter((id) =>
                  checkedColors.has(id),
                ).length;
                return (
                  <fieldset className="basic-color-group" key={group}>
                    <legend>
                      <label className="basic-option">
                        <input
                          type="checkbox"
                          aria-label={`All ${group.toLowerCase()} colors`}
                          checked={checked === ids.length}
                          ref={(input) => {
                            if (input)
                              input.indeterminate =
                                checked > 0 && checked < ids.length;
                          }}
                          onChange={(event) =>
                            toggleColors(ids, event.target.checked)
                          }
                        />
                        {group}
                      </label>
                    </legend>
                    <div className="basic-color-options">
                      {members.map((color) => (
                        <label key={color.color_id} className="basic-option">
                          <input
                            type="checkbox"
                            checked={checkedColors.has(color.color_id)}
                            onChange={(event) =>
                              toggleColors(
                                [color.color_id],
                                event.target.checked,
                              )
                            }
                          />
                          <span
                            className="basic-color-swatch"
                            style={{ backgroundColor: `#${color.rgb}` }}
                            aria-hidden="true"
                          />
                          {color.color_name} ({color.color_id})
                        </label>
                      ))}
                    </div>
                  </fieldset>
                );
              })}
            </fieldset>
          </>
        ))}
    </div>
  );
}
