// Golden screenshot tests (see e2e/README.md). WebKit is the closest engine to the macOS app's WKWebView.
// SPRIG_URL points the tests at an already running dev server and SPRIG_GOLDEN at another golden folder: together they
// make a before/after against an older build (e2e/compare.mjs).
import { defineConfig } from "@playwright/test";

/** Node's process.env, without pulling in Node's types for a few lookups. */
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const url = env.SPRIG_URL ?? "http://localhost:1420";

export default defineConfig({
  testDir: "e2e",
  outputDir: "e2e/results",
  snapshotPathTemplate: `${env.SPRIG_GOLDEN ?? "e2e/golden"}/{platform}-{projectName}/{testFileName}/{arg}{ext}`,
  fullyParallel: true,
  reporter: [["list"], ["html", { outputFolder: env.SPRIG_REPORT ?? "e2e/report", open: "never" }]],
  // threshold 0: any colour change counts (the default 0.2 let a 7% background tint through). Rendering is deterministic.
  expect: { toHaveScreenshot: { maxDiffPixels: 0, threshold: 0, animations: "disabled", caret: "hide", scale: "css" } },
  use: { baseURL: url, viewport: { width: 1280, height: 820 }, locale: "en-US", timezoneId: "Asia/Seoul", colorScheme: "dark" },
  projects: [{ name: "webkit", use: { browserName: "webkit" } }],
  webServer: env.SPRIG_URL ? undefined : { command: "pnpm dev", url, reuseExistingServer: true },
});
