import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [react()],
  test: {
    include: ["src/**/*.vitest.{ts,tsx}"],
    maxWorkers: 2,
    environment: "jsdom",
    setupFiles: ["./src/features/mosaic/vitest.setup.ts"],
  },
});
