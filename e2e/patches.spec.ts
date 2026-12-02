// Applying a patch file from the palette: what it changes, how to apply it, and what came of it.
import { expect, test, type App } from "./app";

async function startApplyPatch(app: App) {
  await app.answer({ "plugin:dialog|open": { value: "/Users/demo/Downloads/0001-queue-store.patch" } });
  await app.page.keyboard.press("Meta+t");
  await app.page.keyboard.type("Apply patch");
  await app.page.keyboard.press("Enter");
  await app.page.locator(".dialog").waitFor();
}

test("a format-patch file is made into commits by default", async ({ app }) => {
  await startApplyPatch(app);
  await expect(app.page.locator(".dialog__title")).toHaveText("Apply 0001-queue-store.patch?");
  await expect(app.page.locator(".dialog__message")).toContainText("Changes lib/sync/queue_store.dart, test/sync/queue_store_test.dart. Made with git format-patch: 2 commits.");
  await expect(app.page.locator(".dialog .field", { hasText: "How" }).locator("select")).toHaveValue("commits");
  await app.shot("apply-patch");
  await app.dialogButton("Apply");
  await expect.poll(() => app.argsOf("apply_patch")).toEqual([{ repo: expect.any(String), file: "/Users/demo/Downloads/0001-queue-store.patch", mode: "commits", threeWay: false }]);
  await expect(app.page.locator(".toast")).toContainText("Made 2 commits from the patch.");
});

test("conflicts from a 3-way apply point to Changes", async ({ app }) => {
  await app.answer({ apply_patch: { value: { conflicts: ["lib/sync/queue_store.dart"] } } });
  await startApplyPatch(app);
  await app.page.locator(".dialog .field", { hasText: "How" }).locator("select").selectOption("index");
  await app.page.locator(".dialog .check", { hasText: "3-way" }).locator("input").check();
  await app.dialogButton("Apply");
  await expect(app.page.locator(".toast")).toContainText("Applied with conflicts in lib/sync/queue_store.dart.");
  await expect.poll(async () => (await app.argsOf("apply_patch"))[0]).toMatchObject({ mode: "index", threeWay: true });
});
