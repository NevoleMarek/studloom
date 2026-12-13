import { normalizePath, preprocessCSS, resolveConfig } from "vite";
import { expect, it } from "vitest";

it("resets the default palette and declares each UI color once as a light-dark pair in the inline theme", async () => {
  const sourceDirectory = normalizePath(import.meta.dirname);
  const colors = new Map<string, string>();
  const config = await resolveConfig(
    {
      configFile: false,
      logLevel: "silent",
      css: {
        postcss: {
          plugins: [
            {
              postcssPlugin: "check-shared-theme-tokens",
              Declaration(declaration) {
                if (
                  declaration.source?.input.file === undefined ||
                  !normalizePath(declaration.source.input.file).startsWith(`${sourceDirectory}/`) ||
                  !declaration.prop.startsWith("--color-")
                ) {
                  return;
                }
                const { prop, value, parent } = declaration;
                expect(normalizePath(declaration.source.input.file), prop).toBe(
                  `${sourceDirectory}/index.css`,
                );
                expect(parent, prop).toMatchObject({
                  type: "atrule",
                  name: "theme",
                  params: "inline",
                });
                expect(colors.has(prop), `Duplicate token ${prop}`).toBe(false);
                colors.set(prop, value);
              },
            },
          ],
        },
      },
    },
    "build",
  );
  await preprocessCSS('@import "./index.css";', `${import.meta.dirname}/theme-probe.css`, config);
  expect(colors.get("--color-*")).toBe("initial");
  colors.delete("--color-*");
  for (const [name, value] of colors) {
    const { style } = document.createElement("span");
    style.color = value;
    expect(style.color, name).toMatch(/^light-dark\(/u);
  }
});
