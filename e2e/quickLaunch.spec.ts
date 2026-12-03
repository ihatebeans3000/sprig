// Next to the sidebar filter: pinned apps open the repository; ⋯ lists every app, the remote's web page, Finder and
// Copy path, and chooses the pinned apps.
import { expect, test, type App } from "./app";

/** The installed apps are read once per run, so the mock's flag is set before the page loads. */
async function withApps(app: App) {
  await app.page.addInitScript(() => { (window as unknown as { __mockLaunchers: boolean }).__mockLaunchers = true; });
  await app.page.reload();
  await app.page.locator(".toolbar").waitFor();
  await app.page.evaluate(() => {
    const w = window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a?: unknown) => Promise<unknown> }; __opened: unknown[] };
    const original = w.__TAURI_INTERNALS__.invoke.bind(w.__TAURI_INTERNALS__);
    w.__opened = [];
    w.__TAURI_INTERNALS__.invoke = (c, a) => {
      if (c === "open_with" || c === "plugin:opener|open_url" || c === "save_settings") w.__opened.push([c, a]);
      return c === "open_with" || c === "plugin:opener|open_url" ? Promise.resolve(null) : original(c, a);
    };
  });
}
const opened = (app: App) => app.page.evaluate(() => (window as unknown as { __opened: [string, Record<string, unknown>][] }).__opened);
const quick = (app: App) => app.page.locator(".quick");

test("the pinned apps sit next to the filter and open the repository", async ({ app }) => {
  await withApps(app);
  await expect(quick(app).locator(".quick__app")).toHaveCount(3);
  await expect(quick(app).locator(".quick__app").first()).toHaveAttribute("title", "Open in VS Code");
  await app.shot("quick-launch");
  await quick(app).locator(".quick__app").first().click();
  await expect.poll(async () => (await opened(app)).find(([c]) => c === "open_with")).toEqual(["open_with", { repo: expect.any(String), id: "vscode" }]);
});

test("⋯ lists every app and opens the branch on the remote's web page", async ({ app }) => {
  await withApps(app);
  await quick(app).locator(".quick__more").click();
  const items = app.page.locator(".ctxmenu__item");
  await expect(items.filter({ hasText: /^Open in / })).toHaveText(["Open in VS Code", "Open in Android Studio", "Open in Xcode", "Open in iTerm"]);
  await items.filter({ hasText: /^Open on GitHub$/ }).click();
  await expect.poll(async () => (await opened(app)).find(([c]) => c === "plugin:opener|open_url")?.[1]?.url).toMatch(/^https:\/\/github\.com\/.+\/tree\/feature\/offline-sync$/);
});

test("Choose pinned apps changes the icons and saves the choice", async ({ app }) => {
  await withApps(app);
  await quick(app).locator(".quick__more").click();
  await app.page.locator(".ctxmenu__item", { hasText: "Choose pinned apps…" }).click();
  await app.page.locator(".dialog .check", { hasText: "Android Studio" }).locator("input").uncheck();
  await app.page.locator(".dialog .check", { hasText: "Xcode" }).locator("input").check();
  await app.dialogButton("Save");
  await expect(quick(app).locator(".quick__app")).toHaveCount(3);
  await expect(quick(app).locator(".quick__app").nth(1)).toHaveAttribute("title", "Open in Xcode");
  const saved = async () => ((await opened(app)).filter(([c]) => c === "save_settings").at(-1)?.[1]?.settings as { launcherPins?: string[] } | undefined)?.launcherPins;
  await expect.poll(saved).toEqual(["vscode", "xcode", "iterm"]);
});

test("without apps, ⋯ still has the web page, Finder and Copy path", async ({ app }) => {
  await expect(quick(app).locator(".quick__app")).toHaveCount(0);
  await quick(app).locator(".quick__more").click();
  await expect(app.page.locator(".ctxmenu__item")).toHaveText(["Open on GitHub", "Reveal in Finder", "Copy path"]);
});
