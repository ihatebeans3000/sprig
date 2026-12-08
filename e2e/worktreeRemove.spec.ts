// git won't delete a branch a worktree has checked out: deleting one offers to remove that worktree (and its folder)
// first. A worktree can also be removed from its own menu. Folders with changes that aren't committed ask once more.
// In the demo, feature/search-filter is checked out in the worktree ~/dev/field-notes-worktrees/search-filter.
import { expect, test, type App } from "./app";

const TREE = "/Users/demo/dev/field-notes-worktrees/search-filter";
const DIRTY = `fatal: '${TREE}' contains modified or untracked files, use --force to delete it`;

const row = (app: App, name: string) => app.page.locator(`.side-row[title^="${name}"]`).first();
const folder = (app: App, name: string) => app.page.locator(".side-row--folder", { has: app.page.locator(".side-row__name", { hasText: new RegExp(`^${name}$`) }) });
const item = (app: App, label: string) => app.page.locator(".ctxmenu__item", { hasText: label }).first();
const commandsOf = async (app: App, names: string[]) => (await app.calls()).filter((c) => names.includes(c));
const WRITES = ["remove_worktree", "delete_branch"];

async function deleteSearchFilter(app: App) {
  if (!(await row(app, "feature/search-filter").isVisible())) await folder(app, "feature").click();
  await row(app, "feature/search-filter").click({ button: "right" });
  await item(app, "Delete…").click();
}

test("deleting a branch checked out in a worktree removes the worktree first", async ({ app }) => {
  await deleteSearchFilter(app);
  await expect(app.page.locator(".dialog")).toContainText(`It's checked out in the worktree at ${TREE}`);
  await expect(app.page.locator(".dialog__choices .check input")).toBeChecked();
  await app.shot("branch-delete-worktree");
  await app.dialogButton("Delete branch");
  await expect.poll(() => commandsOf(app, WRITES)).toEqual(WRITES);
  expect((await app.argsOf("remove_worktree"))[0]).toMatchObject({ path: TREE, force: false });
  await expect(app.page.locator(".toast")).toContainText("Deleted feature/search-filter and its worktree.");
});

test("unchecked, only the branch is deleted (and git says why it can't be)", async ({ app }) => {
  await deleteSearchFilter(app);
  await app.page.locator(".dialog__choices .check input").uncheck();
  await app.dialogButton("Delete branch");
  await expect.poll(() => commandsOf(app, WRITES)).toEqual(["delete_branch"]);
});

test("a worktree with uncommitted changes is removed only after asking again", async ({ app }) => {
  await app.answer({ remove_worktree: { error: DIRTY } });
  await deleteSearchFilter(app);
  await app.dialogButton("Delete branch");
  await expect(app.page.locator(".dialog__title")).toHaveText("Remove search-filter anyway?");
  await app.answer({ remove_worktree: { value: null } });
  await app.dialogButton("Remove anyway");
  await expect.poll(async () => (await app.argsOf("remove_worktree")).map((a) => a.force)).toEqual([false, true]);
  await expect.poll(() => commandsOf(app, ["delete_branch"])).toEqual(["delete_branch"]);
});

test("keeping an unmerged branch after its worktree went says the worktree is gone", async ({ app }) => {
  await app.answer({ delete_branch: { error: "error: the branch 'feature/search-filter' is not fully merged." } });
  await deleteSearchFilter(app);
  await app.dialogButton("Delete branch");
  await expect(app.page.locator(".dialog__title")).toHaveText("feature/search-filter has unmerged commits");
  await app.dialogButton("Cancel");
  await expect(app.page.locator(".toast")).toContainText(`Removed the worktree at ${TREE}. feature/search-filter is kept.`);
  expect(await commandsOf(app, WRITES)).toEqual(WRITES);
});

test("a worktree's menu removes it, and keeps its branch", async ({ app }) => {
  await row(app, TREE).click({ button: "right" });
  await item(app, "Remove worktree…").click();
  await expect(app.page.locator(".dialog")).toContainText("The branch feature/search-filter stays.");
  await app.dialogButton("Remove worktree");
  await expect.poll(() => commandsOf(app, WRITES)).toEqual(["remove_worktree"]);
  await expect(app.page.locator(".toast")).toContainText("Removed the worktree search-filter.");
});
