import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  root: "../..",
  publicDir: "apps/web/public",
  envDir: "apps/web",
  resolve: { tsconfigPaths: true },
  plugins: [react()],
  test: {
    include: ["{apps,packages}/**/*.vitest.{ts,tsx}"],
    maxWorkers: 2,
    environment: "jsdom",
    setupFiles: ["apps/web/src/features/mosaic/vitest.setup.ts"],
  },
});
