import { fetchAllCatalogParts } from "../lib/mosaic-api";
import { basicSize, isReady, type BasicSelection } from "./basic-selection";
import type { SelectedEntry } from "./collections-explorer";

const starterPresets = [
  { title: "1×1 tiles", parts: ["3070b"] },
  { title: "Mixed tiles", parts: ["3070b", "3069b", "3068b"] },
];

export async function loadStarterPieces(
  partIds: readonly string[],
  { allowPartial = false } = {},
) {
  const groups = await Promise.all(
    partIds.map(async (id) => {
      const entries = await fetchAllCatalogParts({
        collections: ["basic", "printed"],
        query: id,
      });
      return entries.filter((entry) => entry.part_id === id && isReady(entry));
    }),
  );
  const selection: SelectedEntry[] = groups.flat().map((entry) => ({
    ...entry,
    originScope: entry.decorated || entry.artwork ? "printed" : "basic",
  }));
  const missing = partIds.filter((_, index) => !groups[index].length);
  if (!selection.length || (!allowPartial && missing.length))
    throw new Error(
      "These pieces are unavailable in this catalog. Choose pieces in Collections.",
    );
  const preferences: BasicSelection["preferences"] = {};
  for (const entry of selection) {
    const size = basicSize(entry);
    if (entry.originScope !== "basic" || !entry.brick_family || !size) continue;
    const pref = (preferences[entry.brick_family] ??= {
      sizes: [],
      colors: [],
    });
    if (!pref.sizes.includes(size)) pref.sizes.push(size);
    if (!pref.colors?.includes(entry.color_id))
      pref.colors?.push(entry.color_id);
  }
  return { selection, preferences, missing };
}

export function StarterPresets({
  busy,
  error,
  appliedCount,
  onSelect,
}: {
  busy: boolean;
  error: string | null;
  appliedCount?: number;
  onSelect: (ids: readonly string[]) => void;
}) {
  return (
    <section className="starter-presets" aria-label="Starter presets">
      <h3>Starter presets</h3>
      <p className="secondary-text">
        Replace your selection with tiles in all available colors.
      </p>
      <div className="starter-actions">
        {starterPresets.map((preset) => (
          <button
            type="button"
            className="button secondary"
            key={preset.title}
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy) onSelect(preset.parts);
            }}
          >
            {preset.title}
          </button>
        ))}
      </div>
      <p role="status" className="preset-status">
        {busy
          ? "Loading starter pieces…"
          : appliedCount !== undefined
            ? `Selected ${appliedCount} part and color ${appliedCount === 1 ? "combination" : "combinations"}.`
            : ""}
      </p>
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
    </section>
  );
}
