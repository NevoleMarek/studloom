import paths from "node:path";

export function requiredFlag(flags: Record<string, string | boolean | undefined>, name: string) {
  const value = flags[name];
  if (typeof value !== "string" || !value) {
    throw new Error(`Missing --${name}`);
  }
  return value;
}
export async function manifestPath(dir: string) {
  const path = paths.join(dir, "snapshot.json");
  return (await Bun.file(path).exists()) ? path : undefined;
}
