// The conflict screens: a merge stopped on lib/sync/sync_service.dart (the mock's conflict file).
import { test, type App } from "./app";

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
