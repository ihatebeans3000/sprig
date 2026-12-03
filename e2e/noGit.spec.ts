// When git can't run, and when a picked folder isn't a repository: Sprig says the real reason.
import { expect, test, type App } from "./app";

const NOT_INSTALLED = "Git isn't installed. macOS offers to install the Command Line Tools, which include git: choose Install in that window, then try again. If you closed it, run xcode-select --install in Terminal. If git is somewhere else, set it in Settings > Git.";
const DOCUMENTS = "/Users/demo/Documents";

async function closeAllTabs(app: App) {
  await app.page.locator(".repo-tab", { hasText: "field-notes" }).click({ button: "right" });
  await app.page.locator(".ctxmenu__item", { hasText: "Close other tabs" }).click();
  await app.page.getByRole("button", { name: "Close field-notes" }).click();
}

test("the start screen says when git isn't installed", async ({ app }) => {
  await app.answer({ git_version: { error: NOT_INSTALLED } });
  await closeAllTabs(app);
  await expect(app.page.locator(".welcome__notice")).toHaveText(NOT_INSTALLED);
  await app.shot("welcome-no-git");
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
