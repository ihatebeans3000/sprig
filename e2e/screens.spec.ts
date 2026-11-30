// The main screens with the mock repository.
import { test } from "./app";

test("history", async ({ app }) => {
  await app.page.locator(".side-row--current").first().waitFor();
  await app.shot("history");
});

test("changes with a diff", async ({ app }) => {
  await app.view("Changes");
  await app.page.locator(".file[data-path]").first().click();
  await app.page.locator(".line--add, .line--del").first().waitFor();
  await app.shot("changes");
});

test("file open in the editor", async ({ app }) => {
  await app.view("Files");
  await app.page.locator(".file-tree .side-row--folder", { hasText: "lib" }).first().click();
  await app.page.locator(".file-tree .side-row:not(.side-row--folder)", { hasText: ".dart" }).first().click();
  await app.page.locator(".cm-editor").waitFor();
  await app.editorReady();
  await app.shot("files");
});

test("settings", async ({ app }) => {
  await app.page.getByRole("button", { name: "Settings" }).click();
  await app.page.locator(".settings").waitFor();
  await app.shot("settings");
});

test("edit history", async ({ app }) => {
  await app.page.locator(".commit").nth(1).click({ button: "right" });
  await app.page.locator(".ctxmenu__item", { hasText: "Edit history from here" }).click();
  await app.page.locator(".rebase").waitFor();
  await app.shot("edit-history");
});
