// Stashes in the history: each one a row above the commit it was made on, drawn as a gray line off it (git's own index
// and untracked commits left out), with the stash's menu and double-click instead of a commit's.
import { expect, test, type App } from "./app";

const stashRows = (app: App) => app.page.locator(".commit:has(.ref--stash)");

async function showBothStashes(app: App) {
  await app.flag("__mockMainStash", true);
  await app.refresh();
  await expect(stashRows(app)).toHaveCount(2);
}

test("stashes are gray lines off the commits they were made on", async ({ app }) => {
  await showBothStashes(app);
  await expect(stashRows(app).first()).toContainText("stash@{0}");
  await expect(stashRows(app).nth(1)).toContainText("stash@{1}");
  await app.shot("stash-rows");
});

test("a stash row has the stash's menu, not a commit's", async ({ app }) => {
  await stashRows(app).first().click({ button: "right" });
  const items = app.page.locator(".ctxmenu__item");
  await expect(items.first()).toHaveText("Apply");
  await expect(items).toHaveText(["Apply", "Pop (apply and drop)", "Drop…"]);
});

test("double-clicking a stash row applies the stash, after asking", async ({ app }) => {
  await stashRows(app).first().dblclick();
  await app.dialogButton("Apply");
  await expect.poll(() => app.calls()).toContain("stash_apply");
  expect(await app.calls()).not.toContain("checkout_commit");
});
