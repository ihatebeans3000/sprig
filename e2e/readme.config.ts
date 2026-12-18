// The README screenshots (e2e/readme.shots.ts, pnpm readme:shots): the golden test setup at twice the pixel density.
import { defineConfig } from "@playwright/test";
import base from "../playwright.config";

export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "readme.shots.ts",
  outputDir: "results",
  reporter: "list",
  use: { ...base.use, viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 },
  webServer: base.webServer && { command: "pnpm dev", url: "http://localhost:1420", reuseExistingServer: true, cwd: ".." },
});
