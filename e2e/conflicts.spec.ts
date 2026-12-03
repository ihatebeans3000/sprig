// The conflict screens: a merge stopped on lib/sync/sync_service.dart (the mock's conflict file).
import { expect, test, type App } from "./app";

async function openConflict(app: App) {
  await app.flag("__mockConflict", true);
  await app.view("Changes");
  await app.refresh();
  await app.page.locator(".group", { hasText: "Conflicts" }).locator(".file[data-path$='sync_service.dart']").click();
  await app.page.locator(".conflictbar").waitFor();
  await app.editorReady();
}

test("inline", async ({ app }) => {
  await openConflict(app);
  await app.shot("inline");
});

test("side by side", async ({ app }) => {
  await openConflict(app);
  await app.page.locator(".conflictbar button", { hasText: "Side by side" }).click();
  await app.page.locator(".merge").waitFor();
  await app.editorReady();
  await app.shot("side-by-side");
});

const RESOLVED_FILE = { text: "class SyncService {}\n", reason: null, size: 21, hash: "resolved", lineEnding: "lf", bom: false, isEditable: true, linkTarget: null };

test("with every conflict picked, ⌘S saves and marks the file resolved", async ({ app }) => {
  await openConflict(app);
  await app.page.locator(".cm-content").click();
  await app.page.keyboard.press("Meta+s");
  await expect(app.page.locator(".errorbar")).toContainText("2 conflicts are left");
  expect(await app.calls()).not.toContain("resolve_conflict_text");
  while (await app.page.locator(".cm-conflictBar").count()) {
    await app.page.locator(".cm-conflictBar button", { hasText: "Accept both" }).first().click();
  }
  await expect(app.page.locator(".conflictbar__left--done")).toHaveText("No conflicts left: save to mark it resolved");
  await app.page.locator(".cm-content").click();
  await app.page.keyboard.press("Meta+s");
  await expect.poll(() => app.calls()).toContain("resolve_conflict_text");
});

test("a file whose markers were edited out elsewhere can be marked resolved", async ({ app }) => {
  await app.flag("__mockConflict", true);
  await app.answer({ read_file: { value: RESOLVED_FILE } });
  await app.view("Changes");
  await app.refresh();
  await app.page.locator(".group", { hasText: "Conflicts" }).locator(".file[data-path$='sync_service.dart']").click();
  await expect(app.page.locator(".conflict__fallback")).toContainText("No conflict markers are left");
  await app.page.locator(".conflict__fallback button", { hasText: "Mark resolved" }).click();
  await expect.poll(async () => (await app.argsOf("resolve_conflict_text"))[0]?.text).toBe(RESOLVED_FILE.text);
});

test("the conflict bar wraps instead of hiding its buttons when narrow", async ({ app }) => {
  await app.page.setViewportSize({ width: 900, height: 820 });
  await openConflict(app);
  await expect(app.page.locator(".conflictbar button", { hasText: "Save and mark resolved" })).toBeInViewport();
});
