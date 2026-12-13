import { csvRows, field, integer } from "./bulk";

export function categoryNameIsTileFamily(name: string) {
  return name.toLowerCase().includes("tile");
}
export async function loadPartCategories(path: string) {
  const categories = new Map<number, string>();
  for await (const row of csvRows(path)) {
    categories.set(integer(field(row, "id")), field(row, "name"));
  }
  return categories;
}
export async function loadPartsFilteredByTileCategories(
  path: string,
  categories: Map<number, string>,
) {
  const parts = new Map<string, string>();
  for await (const row of csvRows(path)) {
    const id = integer(field(row, "part_cat_id"));
    if (categoryNameIsTileFamily(categories.get(id) ?? "")) {
      parts.set(field(row, "part_num"), field(row, "name"));
    }
  }
  return parts;
}
