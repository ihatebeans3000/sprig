// Confirm dialogs before git actions, and what a stash pop that conflicts looks like.
import { expect, test } from "./app";

const CONFLICTED = { path: "lib/sync/sync_service.dart", origPath: null, kind: "conflicted", conflict: "both modified" };

test("push asks first, and Cancel sends nothing", async ({ app }) => {
  await app.tool("Push");
  await app.page.locator(".dialog").waitFor();
  await app.shot("push-confirm");
  await app.dialogButton("Cancel");
  const calls = await app.calls();
  expect(calls).not.toContain("push");
  expect(calls).not.toContain("push_branch");
});

test("switching with changes in the way offers to stash them", async ({ app }) => {
  await app.flag("__mockBlocked", true);
  await app.page.locator(".side-row[role=treeitem]:not(.side-row--current)", { has: app.page.locator(".side-row__name", { hasText: /^main$/ }) }).dblclick();
  await app.page.locator(".dialog").waitFor();
  // Enter takes Switch. After a mouse click in the sidebar list (it takes focus for its arrow keys) WebKit draws no ring on it.
  await expect(app.page.locator(".dialog button", { hasText: "Switch" })).toBeFocused();
  await app.shot("blocked-switch");
});

test("a stash pop that conflicts", async ({ app }) => {
  await app.answer({ stash_apply: { value: { conflicts: [CONFLICTED.path] } }, status: { patch: { operation: null, conflicted: [CONFLICTED] } } });
  const stash = app.page.locator(".side-row[title*='Double-click to apply']");
  await stash.click({ button: "right" });
  await app.page.locator(".ctxmenu__item", { hasText: /^Pop/ }).click();
  await app.dialogButton("Pop");
  await app.page.getByText("conflicts with your files").first().waitFor();
  await app.shot("stash-pop-conflict");
});
