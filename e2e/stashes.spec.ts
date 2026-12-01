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

const ORPHAN = { stash: "e1".padEnd(40, "0"), base: "e2".padEnd(40, "0"), index: "e3".padEnd(40, "0"), untracked: "e4".padEnd(40, "0") };

/**
 * A stash whose base is no longer in any branch (rebased away): not in the loaded history, so clicking it in the sidebar
 * opens the history from the stash itself. The real log then gives the stash, git's index and untracked commits, the base.
 */
async function answerOrphanStash(app: App) {
  const stash = { index: 0, oid: ORPHAN.stash, createdAt: 1796000000, message: "On old-branch: before the rebase",
    parents: [ORPHAN.base, ORPHAN.index, ORPHAN.untracked], authorName: "Sora Kim", authorEmail: "sora@example.com" };
  await app.answer({ stashes: { value: [stash] } });
  await app.page.evaluate((o) => {
    type Invoke = (cmd: string, args?: Record<string, unknown>, opts?: unknown) => Promise<unknown>;
    const internals = (window as unknown as { __TAURI_INTERNALS__: { invoke: Invoke } }).__TAURI_INTERNALS__;
    const previous = internals.invoke.bind(internals);
    const row = (oid: string, parents: string[], subject: string) =>
      ({ oid, parents, refs: [], subject, authorName: "Sora Kim", authorEmail: "sora@example.com", authorTime: 1796000000 });
    const rows = [row(o.stash, [o.base, o.index, o.untracked], "On old-branch: before the rebase"), row(o.index, [o.base], "index on old-branch"),
      row(o.untracked, [], "untracked files on old-branch"), row(o.base, [], "Old base before the rebase")];
    internals.invoke = (cmd, args, opts) => (cmd === "log" && args?.rev === o.stash ? Promise.resolve(rows) : previous(cmd, args, opts));
  }, ORPHAN);
  await app.refresh();
}

test("a stash off the loaded history opens as one stash row, without git's own commits", async ({ app }) => {
  await answerOrphanStash(app);
  await app.page.locator(".side-row[title*='Double-click to apply']").click();
  await expect(app.page.locator(".commit").nth(1)).toContainText("Old base before the rebase");
  await expect(stashRows(app)).toHaveCount(1);
  await expect(stashRows(app)).toContainText("On old-branch: before the rebase");
  await expect(app.page.locator(".commit", { hasText: /index on|untracked files on/ })).toHaveCount(0);
});

test("cherry-pick and revert leave a selected stash out", async ({ app }) => {
  await stashRows(app).first().click();
  await app.page.locator(".commit").nth(1).click({ modifiers: ["Shift"] });
  await expect(app.page.locator(".multi__note", { hasText: "Stashes in the selection are left out" })).toBeVisible();
});
