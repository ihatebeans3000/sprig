// The toolbar's ⋯: open the repository in an installed app (with its icon), the branch on the remote's web page, the
// folder in Finder, or copy its path.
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
    w.__TAURI_INTERNALS__.invoke = (c, a) => (c === "open_with" || c === "plugin:opener|open_url" ? (w.__opened.push([c, a]), Promise.resolve(null)) : original(c, a));
  });
}
const opened = (app: App) => app.page.evaluate(() => (window as unknown as { __opened: [string, Record<string, unknown>][] }).__opened);
const openMenu = (app: App) => app.page.getByRole("button", { name: "Open this repository in…" }).click();
const items = (app: App) => app.page.locator(".ctxmenu__item");

test("⋯ lists every installed app with its icon and opens the repository in one", async ({ app }) => {
  await withApps(app);
  await openMenu(app);
  await expect(items(app).filter({ hasText: /^Open in / })).toHaveText(["Open in VS Code", "Open in Android Studio", "Open in Xcode", "Open in iTerm"]);
  await expect(items(app).filter({ hasText: /^Open in / }).locator("img")).toHaveCount(4);
  await app.shot("open-in-menu");
  await items(app).filter({ hasText: "Open in Xcode" }).click();
  await expect.poll(async () => (await opened(app))[0]).toEqual(["open_with", { repo: expect.any(String), id: "xcode" }]);
});

test("⋯ opens the current branch on the remote's web page", async ({ app }) => {
  await withApps(app);
  await openMenu(app);
  await items(app).filter({ hasText: /^Open on GitHub$/ }).click();
  await expect.poll(async () => (await opened(app))[0]?.[1]?.url).toMatch(/^https:\/\/github\.com\/.+\/tree\/feature\/offline-sync$/);
});

test("without apps, ⋯ still has the web page, Finder and Copy path", async ({ app }) => {
  await openMenu(app);
  await expect(items(app)).toHaveText(["Open on GitHub", "Reveal in Finder", "Copy path"]);
});

test("an SSH host alias opens on the real host's web page", async ({ app }) => {
  const page = await app.page.evaluate(async () => {
    const modulePath = "/src/lib/launch.ts";
    const { remoteWebPage } = (await import(/* @vite-ignore */ modulePath)) as typeof import("../src/lib/launch");
    const remote = { name: "origin", url: "git@github-work:team/app.git", resolvedUrl: "git@github.com:team/app.git" };
    const head = { branch: "main", upstream: "origin/main", ahead: 0, behind: 0, detached: false, unborn: false, oid: null };
    return remoteWebPage([remote], head as never, []);
  });
  expect(page).toEqual({ url: "https://github.com/team/app/tree/main", label: "Open on GitHub" });
});
