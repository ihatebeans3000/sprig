// The Changes view's keys: ↵/⌘S stage or unstage, ⌫/⌘⇧D discard, ⌘⌥⇧S all, ⌘D external diff,
// ⌘C full path, ⌘↵/⌘⇧↵ commit (and push) from anywhere, ⇧⌘ held shows the push, ⌘1 twice goes to the message.
import { expect, test, type App } from "./app";

const QUEUE = "lib/sync/queue_store.dart";
const RETRY = "lib/sync/retry_policy.dart";

async function pick(app: App, path: string) {
  await app.view("Changes");
  await app.page.locator(`.file[data-path='${path}']`).first().click();
}
const lastArgs = async (app: App, cmd: string) => (await app.argsOf(cmd)).at(-1);

test("↵ stages a file, ⌘S unstages a staged one", async ({ app }) => {
  await pick(app, QUEUE);
  await app.page.keyboard.press("Enter");
  await expect.poll(() => lastArgs(app, "stage")).toMatchObject({ paths: [QUEUE] });
  await pick(app, RETRY);
  await app.page.keyboard.press("Meta+s");
  await expect.poll(() => lastArgs(app, "unstage")).toMatchObject({ paths: [RETRY] });
});

test("⌫ and ⌘⇧D discard after asking", async ({ app }) => {
  await pick(app, QUEUE);
  await app.page.keyboard.press("Backspace");
  await expect(app.page.locator(".dialog__title")).toContainText("Discard changes in lib/sync/queue_store.dart?");
  await app.dialogButton("Cancel");
  await app.page.keyboard.press("Meta+Shift+D");
  await expect(app.page.locator(".dialog__title")).toContainText("Discard changes");
  await app.dialogButton("Cancel");
  expect(await app.calls()).not.toContain("discard");
});

test("⌘⌥⇧S stages everything, and unstages everything once nothing is left", async ({ app }) => {
  await app.view("Changes");
  await app.page.keyboard.press("Meta+Alt+Shift+S");
  await expect.poll(async () => ((await lastArgs(app, "stage"))?.paths as string[] | undefined)?.length).toBeGreaterThan(3);
  await app.answer({ status: { patch: { unstaged: [] } } });
  await app.refresh();
  await app.page.keyboard.press("Meta+Alt+Shift+S");
  await expect.poll(() => app.calls()).toContain("unstage");
});

test("⌘D opens the external diff tool, ⌘C copies the full path", async ({ app }) => {
  await pick(app, QUEUE);
  await app.page.keyboard.press("Meta+d");
  await expect.poll(() => lastArgs(app, "open_difftool")).toMatchObject({ path: QUEUE, staged: false });
  await app.page.keyboard.press("Meta+c");
  await expect(app.page.locator(".toast")).toContainText("Copied the path.");
});

test("⌘↵ commits with the focus in the file list; holding ⇧⌘ shows the push", async ({ app }) => {
  await app.view("Changes");
  await app.page.getByLabel("Commit message").fill("Keep the queue across restarts");
  await pick(app, RETRY);
  const push = app.page.locator(".commitbox .check", { hasText: "Push too" }).locator("input");
  const button = app.page.locator(".commitbox .btn--primary");
  await app.page.keyboard.down("Meta");
  await app.page.keyboard.down("Shift");
  await expect(push).toBeChecked();
  await expect(button).toHaveText(/& push$/);
  await app.page.keyboard.up("Shift");
  await app.page.keyboard.up("Meta");
  await expect(push).not.toBeChecked();
  await expect(button).not.toHaveText(/push/);
  await app.page.keyboard.press("Meta+Enter");
  await expect.poll(async () => (await app.calls()).filter((c) => c === "commit" || c === "push")).toEqual(["commit"]);
});

test("⌘1 again in the Changes view goes to the commit message", async ({ app }) => {
  await app.page.keyboard.press("Meta+1");
  await expect(app.page.locator(".side-nav__item--active")).toContainText("Changes");
  await app.page.keyboard.press("Meta+1");
  await expect(app.page.getByLabel("Commit message")).toBeFocused();
});

test("⌥⌘S hides the sidebar; ⌘S saves in the code editor", async ({ app }) => {
  await app.page.keyboard.press("Meta+Alt+s");
  await expect(app.page.locator(".shell--collapsed")).toHaveCount(1);
  await app.page.keyboard.press("Meta+Alt+s");
  await app.view("Files");
  await app.page.locator(".file-tree .side-row--folder", { hasText: "lib" }).first().click();
  await app.page.locator(".file-tree .side-row:not(.side-row--folder)", { hasText: ".dart" }).first().click();
  await app.page.locator(".cm-content").click();
  await app.page.keyboard.type("// edited");
  await app.page.keyboard.press("Meta+s");
  await expect.poll(() => app.calls()).toContain("save_file");
  await expect(app.page.locator(".shell--collapsed")).toHaveCount(0);
});
