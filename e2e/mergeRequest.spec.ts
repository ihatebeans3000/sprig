// A branch's right-click menu opens the host's page for a new pull request (GitHub) or merge request (GitLab).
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
