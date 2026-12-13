import { createRequire } from "node:module";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { type Plugin, defineConfig, normalizePath, searchForWorkspaceRoot } from "vite";

const require = createRequire(import.meta.url);
// Bun's global store places these font assets outside the workspace during development.
const fontDirectories = ["@fontsource-variable/geist", "@fontsource-variable/geist-mono"].map(
  (font) => path.join(path.dirname(require.resolve(`${font}/package.json`)), "files"),
);

const galleryDirectory = `${normalizePath(path.join(import.meta.dirname, "src/components/ui/gallery"))}/`;

const apiDirectory = `${normalizePath(path.join(import.meta.dirname, "../api"))}/`;

const checkBrowserModules: Plugin = {
  name: "check-browser-modules",
  apply: "build",
  generateBundle(_options, bundle) {
    for (const output of Object.values(bundle)) {
      if (output.type === "chunk") {
        const source = output.moduleIds
          .map(normalizePath)
          .find((id) => id.startsWith(galleryDirectory) || id.startsWith(apiDirectory));
        if (source !== undefined) {
          this.error(`Server or development-only module in ${output.fileName}: ${source}`);
        }
      }
    }
  },
};

export default defineConfig({
  build: { license: { fileName: "dependency-licenses.md" } },
  envPrefix: ["VITE_", "NEXT_PUBLIC_"],
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    checkBrowserModules,
  ],
  resolve: { tsconfigPaths: true },
  server: {
    port: Number(process.env.APP_PORT ?? 3000),
    strictPort: true,
    fs: { allow: [searchForWorkspaceRoot(import.meta.dirname), ...fontDirectories] },
    proxy: {
      "^/(v1|api|health|docs|redoc|openapi\\.json)(/|\\?|$)": `http://127.0.0.1:${process.env.PORT ?? 8000}`,
    },
  },
});
