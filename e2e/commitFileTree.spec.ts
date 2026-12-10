// A commit's changed files as a tree: clicking a folder folds it (and says how many files it holds), Option-click folds
// the folders inside it too, and ↑↓ go through the files that show.
import { expect, test, type App } from "./app";

const file = (path: string, kind = "modified") => ({ path, origPath: null, kind, conflict: null });
const FILES = [
  file("app/lib/sync/queue_store.dart"),
  file("app/lib/sync/retry/retry_policy.dart", "added"),
  file("app/lib/sync/retry/backoff.dart", "added"),
  file("app/test/sync/queue_store_test.dart"),
  file("docs/sync.md"),
];

const list = (app: App) => app.page.locator(".cfiles__list");
const dir = (app: App, name: string) => list(app).locator(".file--dir", { has: app.page.locator(".file__path", { hasText: new RegExp(`^${name}$`) }) });
const fileRow = (app: App, name: string) => list(app).locator(".file:not(.file--dir)", { hasText: name });

async function openTree(app: App) {
  await app.answer({ commit_files: { value: FILES } });
  await app.page.locator(".commit").nth(2).click();
  await app.page.getByRole("button", { name: "Show as tree" }).click();
  await expect(list(app).locator(".file:not(.file--dir)")).toHaveCount(5);
}

test("clicking a folder folds it and says how many files it holds, clicking again opens it", async ({ app }) => {
  await openTree(app);
  await dir(app, "app").click();
  await expect(dir(app, "app")).toHaveAttribute("aria-expanded", "false");
  await expect(dir(app, "app").locator(".file__count")).toHaveText("4 files");
  await expect(list(app).locator(".file:not(.file--dir)")).toHaveCount(1);
  await app.shot("commit-files-folded");
  await dir(app, "app").click();
  await expect(list(app).locator(".file:not(.file--dir)")).toHaveCount(5);
});

test("Option-click folds the folders inside too, so opening it again shows them folded", async ({ app }) => {
  await openTree(app);
  await dir(app, "app").click({ modifiers: ["Alt"] });
  await dir(app, "app").click();
  await expect(dir(app, "lib/sync").locator(".file__count")).toHaveText("3 files");
  await expect(dir(app, "test/sync").locator(".file__count")).toHaveText("1 file");
  await dir(app, "lib/sync").click();
  await expect(dir(app, "retry").locator(".file__count")).toHaveText("2 files");
});

test("↑↓ skip the files in a folded folder", async ({ app }) => {
  await openTree(app);
  await dir(app, "retry").click();
  await fileRow(app, "queue_store_test.dart").click();
  await list(app).press("ArrowUp");
  await expect(list(app).locator(".file--selected")).toContainText("queue_store.dart");
  await expect(list(app).locator(".file--selected")).not.toContainText("test");
});
