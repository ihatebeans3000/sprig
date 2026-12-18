// Keys in the sidebar's ref list, tree style: after a click, ↑↓ steps between rows as a click would (a branch shows in
// history), a folder is only stepped on, → / ← open and close it, ← from a branch goes to its folder, and ↓ in the
// filter steps onto the first row.
import { expect, test, type App } from "./app";

const row = (app: App, name: string) => app.page.locator(`.sidebar__scroll .side-row[role="treeitem"]`, { has: app.page.locator(".side-row__name", { hasText: new RegExp(`^${name}$`) }) });
const shown = (app: App) => app.page.locator(".sidebar__scroll .side-row--shown .side-row__name");
const cursor = (app: App) => app.page.locator(".sidebar__scroll .side-row[data-cursor] .side-row__name");

test("↑↓ after a click steps between branches and shows each in history", async ({ app }) => {
  await row(app, "offline-sync").click();
  await app.page.keyboard.press("ArrowDown");
  await expect(shown(app)).toHaveText("search-filter");
  await expect(app.page.locator(".commit--selected")).toContainText("feature/search-filter");
  await app.page.keyboard.press("ArrowUp");
  await expect(shown(app)).toHaveText("offline-sync");
  await expect(app.page.locator(".sidebar__scroll")).toBeFocused();
});

const background = (app: App, name: string) => row(app, name).evaluate((el) => getComputedStyle(el).backgroundColor);
const NONE = "rgba(0, 0, 0, 0)";

test("the row left under a resting mouse shows no hover while the keys move; moving the mouse brings it back", async ({ app }) => {
  await row(app, "offline-sync").click();
  await app.page.keyboard.press("ArrowDown");
  await expect(shown(app)).toHaveText("search-filter");
  await expect.poll(() => background(app, "offline-sync")).toBe(NONE);
  const main = await row(app, "main").boundingBox();
  if (!main) throw new Error("main row not on screen");
  await app.page.mouse.move(main.x + 40, main.y + main.height / 2);
  await expect.poll(() => background(app, "main")).not.toBe(NONE);
});

test("a folder is only stepped on; → opens it and ← closes it", async ({ app }) => {
  await row(app, "search-filter").click();
  await app.page.keyboard.press("ArrowDown");
  await expect(cursor(app)).toHaveText("fix");
  await expect(row(app, "fix")).toHaveAttribute("aria-expanded", "false");
  await expect(shown(app)).toHaveText("search-filter");
  await app.page.keyboard.press("ArrowRight");
  await expect(row(app, "fix")).toHaveAttribute("aria-expanded", "true");
  await app.page.keyboard.press("ArrowLeft");
  await expect(row(app, "fix")).toHaveAttribute("aria-expanded", "false");
  await app.shot("sidebar-keys-folder");
});

test("← from a branch steps out to its folder and leaves it open", async ({ app }) => {
  await row(app, "search-filter").click();
  await app.page.keyboard.press("ArrowLeft");
  await expect(cursor(app)).toHaveText("feature");
  await expect(row(app, "feature")).toHaveAttribute("aria-expanded", "true");
});

test("↓ goes on across sections: past the remote folders onto a stash, which shows in history", async ({ app }) => {
  await row(app, "main").click();
  await app.page.keyboard.press("ArrowDown");
  await expect(cursor(app)).toHaveText("company");
  await app.page.keyboard.press("ArrowDown");
  await expect(cursor(app)).toHaveText("origin");
  await app.page.keyboard.press("ArrowDown"); // Tags is closed, so its rows aren't on screen.
  await expect(cursor(app)).toHaveText(/^WIP on feature\/offline-sync/);
  await expect(app.page.locator(".commit--selected")).toContainText("stash@{0}");
});

test("⇧↓ and ⌥↓ in the filter stay in it", async ({ app }) => {
  const filter = app.page.getByLabel("Filter branches and tags");
  await filter.fill("offline");
  await app.page.keyboard.press("Shift+ArrowDown");
  await app.page.keyboard.press("Alt+ArrowDown");
  await expect(filter).toBeFocused();
});

test("↓ in the filter steps onto the first row", async ({ app }) => {
  await app.page.getByLabel("Filter branches and tags").fill("offline");
  await app.page.keyboard.press("ArrowDown");
  await expect(app.page.locator(".sidebar__scroll")).toBeFocused();
  await expect(cursor(app)).toHaveText("search-filter"); // The worktree (worktrees aren't filtered).
  await app.page.keyboard.press("ArrowDown");
  await expect(shown(app)).toHaveText("feature/offline-sync"); // Filtered branches are listed by full name.
});
