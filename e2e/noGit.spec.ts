// A machine without git: the start screen asks what to do. A picked folder that isn't a repository says so.
import { expect, test, type App } from "./app";

const DOCUMENTS = "/Users/demo/Documents";
const NO_GIT = { source: "none", path: null, version: null, error: "Git isn't installed.", bundledAvailable: true, canInstallTools: true };
const INCLUDED = { source: "bundled", path: "/Applications/Sprig.app/Contents/Resources/git/bin/git", version: "git version 2.56.1", error: null, bundledAvailable: true, canInstallTools: true };

async function closeAllTabs(app: App) {
  await app.page.locator(".repo-tab", { hasText: "field-notes" }).click({ button: "right" });
  await app.page.locator(".ctxmenu__item", { hasText: "Close other tabs" }).click();
  await app.page.getByRole("button", { name: "Close field-notes" }).click();
}

test("without git the start screen offers the included git, Apple's tools or a path", async ({ app }) => {
  await app.answer({ git_info: { value: NO_GIT } });
  await closeAllTabs(app);
  const card = app.page.locator(".gitmissing");
  await expect(card).toContainText("Git isn't installed");
  await app.shot("welcome-no-git");
  await card.getByRole("button", { name: "Install Apple's Command Line Tools" }).click();
  await expect(card).toContainText("Finish in Apple's installer window");
  expect(await app.argsOf("install_command_line_tools")).toHaveLength(1);
});

test("choosing the included git saves it and the question goes away", async ({ app }) => {
  await app.answer({ git_info: { value: NO_GIT } });
  await closeAllTabs(app);
  await app.answer({ git_info: { value: INCLUDED } });
  await app.page.getByRole("button", { name: "Use the git included with Sprig" }).click();
  await expect(app.page.locator(".gitmissing")).toHaveCount(0);
  const lastSaved = async () => ((await app.argsOf("save_settings")).at(-1)?.settings as { useBundledGit?: boolean } | undefined)?.useBundledGit;
  await expect.poll(lastSaved).toBe(true);
});

test("Settings > Git says which git runs and offers the included one", async ({ app }) => {
  await app.answer({ git_info: { value: INCLUDED } });
  await app.page.getByRole("button", { name: "Settings" }).click();
  await app.page.locator(".settings__tab", { hasText: "Git" }).click();
  await expect(app.page.locator(".settings")).toContainText("Using git version 2.56.1, included with Sprig");
  await expect(app.page.getByRole("checkbox", { name: "Use the git included with Sprig" })).toBeAttached();
});

test("a picked folder that isn't a repository says so, not that it was moved or deleted", async ({ app }) => {
  await app.flag("__mockGone", [DOCUMENTS]);
  await app.answer({
    "plugin:dialog|open": { value: DOCUMENTS },
    open_repo: { error: "Documents isn't a git repository. Open a folder that has one, or clone one." },
  });
  await app.page.keyboard.press("Meta+o");
  await expect(app.page.getByText("Documents isn't a git repository.").first()).toBeVisible();
  await expect(app.page.locator(".dialog__title")).toHaveCount(0);
});
