import { defineConfig, devices } from "@playwright/test";

const port = process.env.E2E_PORT ?? "4173";
const galleryPort = process.env.GALLERY_PORT ?? "5174";

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  projects: [
    {
      name: "chromium",
      testIgnore: "gallery.e2e.ts",
      use: { ...devices["Desktop Chrome"], baseURL: `http://localhost:${port}` },
    },
    {
      name: "gallery",
      testMatch: "gallery.e2e.ts",
      use: { ...devices["Desktop Chrome"], baseURL: `http://localhost:${galleryPort}` },
    },
  ],
  webServer: [
    {
      command: "bun dist/index.js",
      cwd: "apps/api",
      env: { PORT: port, WEB_DIST: "../web/dist", LEGO_ART_CATALOG_DB: "" },
      url: `http://localhost:${port}/api/health`,
    },
    {
      command: `bun run dev --port ${galleryPort} --strictPort`,
      cwd: "apps/web",
      url: `http://localhost:${galleryPort}/gallery`,
    },
  ],
});
