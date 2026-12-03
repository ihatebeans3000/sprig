// Search everywhere (⌘T): a file opens its code in the Files view; ⌘↵ shows its history instead.
import { expect, test, type App } from "./app";

async function findFile(app: App, text: string) {
  await app.page.keyboard.press("Meta+t");
  await app.page.keyboard.type(text);
  await expect(app.page.locator(".palette__list")).toContainText("queue_store.dart");
}

test("choosing a file shows its code in the Files view", async ({ app }) => {
  await findFile(app, "queue_store.dart");
  await app.page.keyboard.press("Enter");
  await expect(app.page.locator(".file-tree [role=treeitem][aria-selected=true]")).toContainText("queue_store.dart");
  await app.page.locator(".cm-editor").waitFor();
  await app.editorReady();
  await expect(app.page.locator(".side-nav__item--active")).toContainText("Files");
});

test("⌘↵ on a file shows its history", async ({ app }) => {
  await app.view("Files");
  await findFile(app, "queue_store.dart");
  await app.page.keyboard.press("Meta+Enter");
  await expect(app.page.locator(".side-nav__item--active")).toContainText("History");
  await expect.poll(async () => (await app.argsOf("log")).at(-1)?.path).toBe("lib/sync/queue_store.dart");
});
