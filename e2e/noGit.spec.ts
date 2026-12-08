// A machine without git: Sprig opens on a screen that says how to get it and goes on by itself once git is there.
// A picked folder that isn't a repository says so.
import { expect, test } from "./app";

const DOCUMENTS = "/Users/demo/Documents";
const NO_INSTALLER = { source: "none", path: null, version: null, error: "Git isn't installed.", canInstallTools: false };

test("without git Sprig asks for it first and goes on once it is installed", async ({ app }) => {
  await app.restart(() => { (window as unknown as { __mockNoGit: boolean }).__mockNoGit = true; });
  const setup = app.page.locator(".gitmissing");
  await expect(setup).toContainText("Git isn't installed");
  await expect(app.page.locator(".toolbar, .welcome__head")).toHaveCount(0);
  await app.shot("git-setup");
  await setup.getByRole("button", { name: "Install Apple's Command Line Tools" }).click();
  await expect(setup).toContainText("Finish in Apple's installer window");
  expect(await app.argsOf("install_command_line_tools")).toHaveLength(1);
  await app.flag("__mockNoGit", false);
  await expect(app.page.locator(".toolbar")).toBeVisible();
  await expect(setup).toHaveCount(0);
});

test("closing Apple's installer before git is there says so", async ({ app }) => {
  await app.restart(() => { (window as unknown as { __mockNoGit: boolean }).__mockNoGit = true; });
  await app.answer({ command_line_tools_installer_open: { value: true } });
  const setup = app.page.locator(".gitmissing");
  await setup.getByRole("button", { name: "Install Apple's Command Line Tools" }).click();
  await expect.poll(async () => (await app.argsOf("command_line_tools_installer_open")).length, { timeout: 5_000 }).toBeGreaterThan(0);
  await expect(setup).toContainText("Finish in Apple's installer window");
  await app.answer({ command_line_tools_installer_open: { value: false } });
  await expect(setup).toContainText("Apple's installer closed before git was installed.", { timeout: 5_000 });
});

test("without Apple's installer it links to the download page, and a path can be set instead", async ({ app }) => {
  await app.restart(() => { (window as unknown as { __mockNoGit: boolean }).__mockNoGit = true; });
  await app.answer({ git_info: { value: NO_INSTALLER } });
  const download = app.page.getByRole("button", { name: "Download Git" });
  await download.click();
  await expect.poll(async () => (await app.argsOf("plugin:opener|open_url")).at(-1)?.url).toBe("https://git-scm.com/downloads");
  await app.page.getByRole("button", { name: "Set where git is…" }).click();
  await expect(app.page.locator(".settings")).toContainText("Git executable");
});

test("Settings > Git says which git runs", async ({ app }) => {
  await app.page.getByRole("button", { name: "Settings" }).click();
  await app.page.locator(".settings__tab", { hasText: "Git" }).click();
  await expect(app.page.locator(".settings")).toContainText("Using git version 2.50.1 (/usr/bin/git)");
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
