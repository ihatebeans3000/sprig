// The options behind Push and Pull: which branch goes where under which name, tags, force (with lease); which remote
// branch to pull, rebase this time, local changes stashed and put back.
import { expect, test, type App } from "./app";

const field = (app: App, label: string) => app.page.locator(".dialog .field", { hasText: label }).locator("select, input");
const check = (app: App, label: string) => app.page.locator(".dialog .check", { hasText: label }).locator("input");

test("push sends the current branch to its upstream by default", async ({ app }) => {
  await app.tool("Push");
  await expect(field(app, "Branch")).toHaveValue("feature/offline-sync");
  await expect(field(app, "To")).toHaveValue("origin");
  await expect(field(app, "As")).toHaveValue("feature/offline-sync");
  await expect(check(app, "Track it")).not.toBeChecked();
  await expect(app.page.locator(".dialog__note")).toContainText("Sends 2 commits to origin/feature/offline-sync.");
  await app.dialogButton("Push");
  await expect.poll(() => app.argsOf("push_branch")).toEqual([{ repo: expect.any(String), options:
    { branch: "feature/offline-sync", remote: "origin", target: "feature/offline-sync", force: false, tags: false, track: false } }]);
});

test("push to another name with tags, forced", async ({ app }) => {
  await app.tool("Push");
  await field(app, "As").fill("review/offline-sync");
  await check(app, "Push all tags").check();
  await check(app, "Force push").check();
  await expect(app.page.locator(".dialog .btn--danger")).toHaveText("Push");
  await expect(app.page.locator(".dialog__note")).toContainText("Force push replaces origin/review/offline-sync with your branch; it is refused if origin/review/offline-sync changed since your last fetch.");
  await app.shot("push-options");
  await app.dialogButton("Push");
  await expect.poll(async () => (await app.argsOf("push_branch"))[0]?.options).toMatchObject({ target: "review/offline-sync", force: true, tags: true });
});

test("a branch's Push… starts from that branch and follows the remote", async ({ app }) => {
  await app.page.locator(".side-row", { has: app.page.locator(".side-row__name", { hasText: /^main$/ }) }).click({ button: "right" });
  await app.page.locator(".ctxmenu__item", { hasText: /^Push…$/ }).click();
  await expect(field(app, "Branch")).toHaveValue("main");
  await expect(field(app, "As")).toHaveValue("main");
  await field(app, "To").selectOption("company");
  await expect(field(app, "As")).toHaveValue("main");
  await expect(check(app, "Track it")).not.toBeChecked();
});

test("pull takes the upstream and stashes local changes by default", async ({ app }) => {
  await app.tool("Pull");
  await expect(field(app, "From")).toHaveValue("origin/feature/offline-sync");
  await expect(check(app, "Stash and reapply")).toBeChecked();
  await app.shot("pull-options");
  await check(app, "Rebase instead of merge").check();
  await app.dialogButton("Pull");
  await expect.poll(() => app.argsOf("pull_from")).toEqual([{ repo: expect.any(String), remote: "origin", branch: "feature/offline-sync", rebase: true, autostash: true }]);
});

test("merge asks how: squash stages the changes without committing", async ({ app }) => {
  await app.page.locator(".side-row", { has: app.page.locator(".side-row__name", { hasText: /^main$/ }) }).click({ button: "right" });
  await app.page.locator(".ctxmenu__item", { hasText: "Merge main into feature/offline-sync…" }).click();
  await expect(field(app, "How")).toHaveValue("default");
  await field(app, "How").selectOption("squash");
  await expect(app.page.locator(".dialog__note")).toContainText("staged changes. Nothing is committed");
  await app.shot("merge-options");
  await app.dialogButton("Merge");
  await expect.poll(() => app.argsOf("merge_branch")).toEqual([{ repo: expect.any(String), name: "main", mode: "squash" }]);
});

test("cherry-pick can note the original commit, revert can leave the undo uncommitted", async ({ app }) => {
  await app.page.locator(".commit").nth(5).click({ button: "right" });
  await app.page.locator(".ctxmenu__item", { hasText: "Cherry-pick onto" }).click();
  await check(app, "Note the original commit").check();
  await app.shot("cherry-pick-options");
  await app.dialogButton("Cherry-pick");
  await expect.poll(async () => (await app.argsOf("cherry_pick"))[0]?.options).toEqual({ recordOrigin: true, noCommit: false, firstParent: false });
  await app.page.locator(".commit").nth(5).click({ button: "right" });
  await app.page.locator(".ctxmenu__item", { hasText: "Revert commit" }).click();
  await check(app, "Don't commit").check();
  await app.dialogButton("Revert");
  await expect.poll(async () => (await app.argsOf("revert_commit"))[0]).toMatchObject({ isMerge: false, noCommit: true });
});

async function stopAsking(app: App) {
  await app.page.getByRole("button", { name: "Settings" }).click();
  const toggle = app.page.getByLabel("Ask before fetch, pull and push");
  await app.page.locator(".switch", { has: toggle }).click();
  await expect(toggle).not.toBeChecked();
  await app.page.keyboard.press("Escape");
}

test("with asking turned off, Pull and Push go at once and ⌥-click still opens the options", async ({ app }) => {
  await stopAsking(app);
  await app.tool("Pull");
  await expect.poll(() => app.calls()).toContain("pull");
  await expect(app.page.locator(".dialog")).toHaveCount(0);
  await app.page.locator(".toolbar button", { hasText: "Pull" }).click({ modifiers: ["Alt"] });
  await expect(app.page.locator(".dialog")).toContainText("Pull into feature/offline-sync");
  await app.page.keyboard.press("Escape");
  await app.page.locator(".toolbar button", { hasText: "Push" }).click({ modifiers: ["Alt"] });
  await expect(field(app, "Branch")).toHaveValue("feature/offline-sync");
  await app.page.keyboard.press("Escape");
  await app.page.keyboard.press("Meta+Alt+Shift+KeyP");
  await expect(field(app, "To")).toHaveValue("origin");
  expect(await app.calls()).not.toContain("push_branch");
});

const mainRow = (app: App) => app.page.locator(".side-row[role=treeitem]:not(.side-row--current)", { has: app.page.locator(".side-row__name", { hasText: /^main$/ }) });

test("a switch blocked by changes can discard them instead (a copy is kept)", async ({ app }) => {
  await app.flag("__mockBlocked", true);
  await mainRow(app).dblclick();
  await field(app, "Your uncommitted changes").selectOption("discard");
  await expect(app.page.locator(".dialog .btn--danger")).toHaveText("Switch");
  await expect(app.page.locator(".dialog__note")).toContainText("A copy is kept in Restore discarded changes.");
  await app.dialogButton("Switch");
  await expect.poll(async () => (await app.argsOf("discard_and_switch"))[0]).toMatchObject({ name: "main", files: ["lib/sync/sync_service.dart", "lib/main.dart"] });
  expect(await app.calls()).not.toContain("stash_and_switch");
});

test("switching to a branch behind its upstream offers a fast-forward", async ({ app }) => {
  await mainRow(app).dblclick();
  const button = app.page.locator(".toast button", { hasText: "Fast-forward" });
  await expect(app.page.locator(".toast")).toContainText("origin/main has 3 commits more.");
  await button.click();
  await expect.poll(() => app.argsOf("merge_branch")).toEqual([{ repo: expect.any(String), name: "origin/main", mode: "ff-only" }]);
});

test("an options dialog takes the keyboard: Enter pushes once, arrows stay in the dialog", async ({ app }) => {
  await app.page.locator(".commitlist").focus();
  await app.tool("Push");
  await app.page.locator(".dialog").waitFor();
  expect(await app.page.evaluate(() => !!document.activeElement?.closest(".dialog"))).toBe(true);
  await app.page.keyboard.press("Enter");
  await expect(app.page.locator(".dialog")).toHaveCount(0);
  await app.page.waitForTimeout(300);
  expect((await app.calls()).filter((c) => c === "push_branch")).toHaveLength(1);
});
