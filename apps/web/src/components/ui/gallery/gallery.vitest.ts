import { build, normalizePath } from "vite";
import { expect, it } from "vitest";

const uiModules = import.meta.glob<Record<string, unknown>>(
  ["../*.tsx", "!../*.vitest.tsx", "!../*.test.tsx"],
  { eager: true },
);

it("includes every public UI component in the gallery bundle", async () => {
  const result = await build({
    root: `${import.meta.dirname}/../../../..`,
    configFile: false,
    publicDir: false,
    logLevel: "silent",
    resolve: { tsconfigPaths: true },
    build: {
      write: false,
      minify: false,
      lib: { entry: `${import.meta.dirname}/gallery.tsx`, formats: ["es"] },
    },
  });
  const output = Array.isArray(result) ? result[0] : result;
  if (!output || !("output" in output)) {
    throw new Error("Missing gallery bundle");
  }
  const chunks = output.output.filter((entry) => entry.type === "chunk");
  for (const [file, module] of Object.entries(uiModules)) {
    const id = normalizePath(`${import.meta.dirname}/${file}`);
    for (const [name, value] of Object.entries(module)) {
      if (
        /^[A-Z]/u.test(name) &&
        (typeof value === "function" ||
          (value !== null && typeof value === "object" && "$$typeof" in value))
      ) {
        expect(
          chunks.some((chunk) => chunk.modules[id]?.renderedExports.includes(name) === true),
          `${name} from ${file} is missing from the gallery`,
        ).toBe(true);
      }
    }
  }
});
