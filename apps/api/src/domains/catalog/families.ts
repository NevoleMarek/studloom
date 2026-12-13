import { type BrickFamilyCount, FAMILY_LABELS, brickFamilySchema } from "@lego-art/shared";

export function familiesWithCounts(counts: ReadonlyMap<string, number>): BrickFamilyCount[] {
  const families: BrickFamilyCount[] = [];
  for (const key of brickFamilySchema.options) {
    families.push({
      key,
      label: FAMILY_LABELS[key],
      ready_count: counts.get(key) ?? 0,
    });
  }
  return families;
}
