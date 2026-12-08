// Files view, "Changes since": the last commit, or where the branch started from its base (origin/main in the demo).
// feature/offline-sync changed main.dart in a commit (maxRetries 2 → 5) and added pending() to queue_store.dart.
import { expect, test, type App } from "./app";

async function openFile(app: App, name: string) {
  await app.page.keyboard.press("Meta+t");
  await app.page.keyboard.type(name);
  await expect(app.page.locator(".palette__list")).toContainText(name);
  await app.page.keyboard.press("Enter");
  await app.page.locator(".cm-editor").waitFor();
  await app.editorReady();
}

const compare = (app: App) => app.page.locator(".files-compare");
const baseButton = (app: App) => compare(app).locator(".files-compare__base");
const treeRow = (app: App, name: string) => app.page.locator(".file-tree .side-row", { hasText: name });
const bars = (app: App) => app.page.locator(".cm-changes-gutter .cm-change");

async function compareWithBranch(app: App) {
  await app.view("Files");
  await baseButton(app).click();
  await expect(baseButton(app)).toHaveText("origin/main");
}

test("the last commit is compared with by default, so a change committed on the branch isn't marked", async ({ app }) => {
  await openFile(app, "main.dart");
  await expect(compare(app).getByRole("radio", { name: "Last commit" })).toHaveAttribute("aria-checked", "true");
  await expect(treeRow(app, "main.dart").locator(".file-tree__mark")).toHaveCount(0);
  await expect(bars(app)).toHaveCount(0);
});

test("comparing with the branch start marks what the branch changed, committed or not", async ({ app }) => {
  await compareWithBranch(app);
  await openFile(app, "main.dart");
  await expect(treeRow(app, "main.dart").locator(".file-tree__mark")).toHaveText("M");
  await expect(bars(app)).toHaveCount(1);
  await app.page.locator(".cm-change--modified").click();
  await expect(app.page.locator(".cm-peek__summary")).toHaveText("Changed since origin/main · 1 of 1");
  await expect(app.page.locator(".cm-peek__old")).toHaveText("  static const maxRetries = 2;");
  await expect(app.page.getByRole("button", { name: "Revert to the lines in origin/main" })).toBeVisible();
  await app.shot("files-compare-branch");
});

test("a file changed both ways shows the whole branch's changes", async ({ app }) => {
  await compareWithBranch(app);
  await openFile(app, "queue_store.dart");
  // The doc comment (added), maxRetries, and pending() written where _notify() was: one change over lines 13-17.
  await expect(app.page.locator(".cm-change--added")).toHaveCount(1);
  await expect(app.page.locator(".cm-change--modified")).toHaveCount(6);
  await expect(app.page.locator(".cm-change--removed")).toHaveCount(0);
  await expect.poll(async () => (await app.argsOf("read_file")).at(-1)?.path).toBe("lib/sync/queue_store.dart");
});

test("another base branch can be picked, and automatic again", async ({ app }) => {
  await compareWithBranch(app);
  await baseButton(app).click();
  await app.page.getByRole("menuitem", { name: "main", exact: true }).click();
  await expect.poll(async () => (await app.argsOf("branch_start")).at(-1)?.base).toBe("main");
  await expect(baseButton(app)).toHaveText("main");
  await baseButton(app).click();
  await app.page.getByRole("menuitem", { name: /^Find it automatically/ }).click();
  await expect.poll(async () => (await app.argsOf("branch_start")).at(-1)?.base).toBe(null);
});

test("when the branch start can't be found, it says so and marks changes since the last commit", async ({ app }) => {
  await app.answer({ branch_start: { error: "Found no branch to compare with (develop, main or master). Pick one." } });
  await app.view("Files");
  await baseButton(app).click();
  await expect(compare(app).locator(".files-compare__error")).toContainText("Found no branch to compare with");
  await openFile(app, "queue_store.dart");
  await app.page.locator(".cm-change--modified").click();
  await expect(app.page.locator(".cm-peek__summary")).toHaveText("Changed since the last commit · 2 of 3");
});
