// A branch's right-click menu, and a commit's in the history, open the host's page for a new pull request (GitHub) or
// merge request (GitLab).
import { expect, test, type App } from "./app";

const row = (app: App, name: string) => app.page.locator(`.side-row[title^="${name}"]`).first();
const folder = (app: App, name: string) => app.page.locator(".side-row--folder", { has: app.page.locator(".side-row__name", { hasText: new RegExp(`^${name}$`) }) });
const item = (app: App, label: string) => app.page.locator(".ctxmenu__item", { hasText: label });
const lastOpened = async (app: App) => (await app.argsOf("plugin:opener|open_url")).at(-1)?.url;

test("a pushed branch opens the pull request page on GitHub", async ({ app }) => {
  await row(app, "feature/offline-sync").click({ button: "right" });
  await item(app, "Create pull request").click();
  await expect.poll(() => lastOpened(app)).toBe("https://github.com/demo/field-notes/pull/new/feature/offline-sync");
});

test("a remote branch on a GitLab server opens the merge request page", async ({ app }) => {
  await folder(app, "company").click();
  await row(app, "company/main").click({ button: "right" });
  await item(app, "Create merge request").click();
  await expect.poll(() => lastOpened(app)).toBe("https://git.example.co/mobile/apps/field-notes/-/merge_requests/new?merge_request%5Bsource_branch%5D=main");
});

test("a branch that isn't pushed yet says so instead", async ({ app }) => {
  await folder(app, "fix").click();
  await row(app, "fix/duplicate-notifications").click({ button: "right" });
  await expect(item(app, "Create pull request (push it first)")).toBeDisabled();
});

/** The history row whose chips include exactly this ref name. */
const commitWith = (app: App, ref: string) =>
  app.page.locator(".commit", { has: app.page.locator(".ref__name", { hasText: new RegExp(`^${ref}$`) }) }).first();

test("a commit in the history offers a request for each pushed branch on it, once per branch on the server", async ({ app }) => {
  await commitWith(app, "origin/main").click({ button: "right" });
  await expect(app.page.locator(".ctxmenu__item", { hasText: /^Create (pull|merge) request/ })).toHaveText(["Create pull request for main"]);
  await item(app, "Create pull request for main").click();
  await expect.poll(() => lastOpened(app)).toBe("https://github.com/demo/field-notes/pull/new/main");
  await commitWith(app, "company/main").click({ button: "right" });
  await item(app, "Create merge request for main").click();
  await expect.poll(() => lastOpened(app)).toBe("https://git.example.co/mobile/apps/field-notes/-/merge_requests/new?merge_request%5Bsource_branch%5D=main");
});

test("a commit whose branch isn't pushed yet says so in the history too", async ({ app }) => {
  await commitWith(app, "fix/duplicate-notifications").click({ button: "right" });
  await expect(item(app, "Create pull request for fix/duplicate-notifications (push it first)")).toBeDisabled();
});

test("a branch pushed without tracking is found by its name on the remote", async ({ app }) => {
  const branch = (name: string, remote: boolean) => ({ name, oid: "1".repeat(40), remote, current: false, upstream: null, track: null, committedAt: 0 });
  await app.answer({ branches: { value: [branch("fix/duplicate-notifications", false), branch("origin/fix/duplicate-notifications", true)] } });
  await app.refresh();
  await folder(app, "fix").click();
  await row(app, "fix/duplicate-notifications").click({ button: "right" });
  await item(app, "Create pull request").click();
  await expect.poll(() => lastOpened(app)).toBe("https://github.com/demo/field-notes/pull/new/fix/duplicate-notifications");
});
