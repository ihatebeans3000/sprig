// Creating a pull request (GitHub) or merge request (GitLab) from a branch: its right-click menu in the sidebar, or its
// submenu in a commit's menu in the history. A branch not on the server yet is pushed first.
import { expect, test, type App } from "./app";

const row = (app: App, name: string) => app.page.locator(`.side-row[title^="${name}"]`).first();
const folder = (app: App, name: string) => app.page.locator(".side-row--folder", { has: app.page.locator(".side-row__name", { hasText: new RegExp(`^${name}$`) }) });
const item = (app: App, label: string) => app.page.locator(".ctxmenu__item", { hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).first();
const lastOpened = async (app: App) => (await app.argsOf("plugin:opener|open_url")).at(-1)?.url;
const GITHUB = "https://github.com/demo/field-notes/pull/new/";
const GITLAB = "https://git.example.co/mobile/apps/field-notes/-/merge_requests/new?merge_request%5Bsource_branch%5D=";

/** The history row whose chips include exactly this ref name. */
const commitWith = (app: App, ref: string) =>
  app.page.locator(".commit", { has: app.page.locator(".ref__name", { hasText: new RegExp(`^${ref}$`) }) }).first();

test("a pushed branch opens the pull request page on GitHub", async ({ app }) => {
  await row(app, "feature/offline-sync").click({ button: "right" });
  await item(app, "Create pull request").click();
  await expect.poll(() => lastOpened(app)).toBe(`${GITHUB}feature/offline-sync`);
});

test("a remote branch on a GitLab server opens the merge request page", async ({ app }) => {
  await folder(app, "company").click();
  await row(app, "company/main").click({ button: "right" });
  await item(app, "Create merge request").click();
  await expect.poll(() => lastOpened(app)).toBe(`${GITLAB}main`);
});

test("a branch not on the server is pushed first, then its page opens", async ({ app }) => {
  await folder(app, "fix").click();
  await row(app, "fix/duplicate-notifications").click({ button: "right" });
  await item(app, "Push and create pull request…").click();
  await expect(app.page.locator(".dialog")).toContainText("Push");
  await app.dialogButton("Push");
  await expect.poll(async () => (await app.argsOf("push_branch")).at(-1)?.options).toMatchObject({ branch: "fix/duplicate-notifications", remote: "origin" });
  await expect.poll(() => lastOpened(app)).toBe(`${GITHUB}fix/duplicate-notifications`);
});

test("a branch pushed without tracking is found by its name on the remote", async ({ app }) => {
  const branch = (name: string, remote: boolean) => ({ name, oid: "1".repeat(40), remote, current: false, upstream: null, track: null, committedAt: 0 });
  await app.answer({ branches: { value: [branch("fix/duplicate-notifications", false), branch("origin/fix/duplicate-notifications", true)] } });
  await app.refresh();
  await folder(app, "fix").click();
  await row(app, "fix/duplicate-notifications").click({ button: "right" });
  await item(app, "Create pull request").click();
  await expect.poll(() => lastOpened(app)).toBe(`${GITHUB}fix/duplicate-notifications`);
});

test("a commit's menu starts with its branches, each a submenu with that branch's menu", async ({ app }) => {
  await commitWith(app, "origin/main").click({ button: "right" });
  const top = app.page.locator(".ctxmenu").first().locator(".ctxmenu__item");
  await expect(top.nth(0)).toHaveText(/^main/);
  await expect(top.nth(1)).toHaveText(/^origin\/main/);
  await item(app, "origin/main").click();
  await app.shot("commit-branch-submenu");
  await item(app, "Create pull request").click();
  await expect.poll(() => lastOpened(app)).toBe(`${GITHUB}main`);
  await commitWith(app, "company/main").click({ button: "right" });
  await item(app, "company/main").click();
  await item(app, "Create merge request").click();
  await expect.poll(() => lastOpened(app)).toBe(`${GITLAB}main`);
});

test("in the history a branch not on the server offers to push it first", async ({ app }) => {
  await commitWith(app, "fix/duplicate-notifications").click({ button: "right" });
  await item(app, "fix/duplicate-notifications").click();
  await expect(item(app, "Push and create pull request…")).toBeEnabled();
});
