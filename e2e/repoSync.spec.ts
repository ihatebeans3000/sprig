// Outside changes: the file watcher says what to reload. A working file or the index reads only the status; refs,
// HEAD or config read everything; a status that shows the head moved reads everything too. While the window is hidden
// changes wait, and it reloads once when shown.
import { expect, test, type App } from "./app";

const ROOT = "/Users/demo/dev/field-notes";

async function changed(app: App, scope: "status" | "all", root = ROOT) {
  await app.page.evaluate(([s, r]) => {
    const internals = (window as unknown as { __TAURI_INTERNALS__: { invoke: (cmd: string, args: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__;
    return internals.invoke("plugin:event|emit", { event: "repo-changed", payload: { root: r, scope: s } });
  }, [scope, root]);
}

const count = async (app: App, cmd: string) => (await app.calls()).filter((c) => c === cmd).length;

/** Waits for the first load, then returns how many status and branch reads there were. */
async function settled(app: App) {
  await expect(app.page.locator(".commit").first()).toBeVisible();
  await app.page.waitForTimeout(300);
  return { status: await count(app, "status"), branches: await count(app, "branches") };
}

async function setHidden(app: App, isHidden: boolean) {
  await app.page.evaluate((h) => {
    Object.defineProperty(document, "visibilityState", { value: h ? "hidden" : "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, isHidden);
}

test("a changed working file reads only the status", async ({ app }) => {
  const before = await settled(app);
  await changed(app, "status");
  await expect.poll(() => count(app, "status")).toBe(before.status + 1);
  await app.page.waitForTimeout(300);
  expect(await count(app, "branches")).toBe(before.branches);
});

test("changed refs read everything", async ({ app }) => {
  const before = await settled(app);
  await changed(app, "all");
  await expect.poll(() => count(app, "branches")).toBe(before.branches + 1);
});

test("a status that shows the head moved reads everything", async ({ app }) => {
  const before = await settled(app);
  await app.answer({ status: { patch: { head: { branch: "feature/offline-sync", oid: "a".repeat(40), detached: false, unborn: false, upstream: null, ahead: 0, behind: 0 } } } });
  await changed(app, "status");
  await expect.poll(() => count(app, "branches")).toBe(before.branches + 1);
});

test("changes in another repository are left alone", async ({ app }) => {
  const before = await settled(app);
  await changed(app, "all", "/Users/demo/dev/billing-service");
  await app.page.waitForTimeout(300);
  expect(await count(app, "status")).toBe(before.status);
});

test("while hidden, changes wait and reload once when shown", async ({ app }) => {
  const before = await settled(app);
  await setHidden(app, true);
  await changed(app, "status");
  await changed(app, "all");
  await app.page.waitForTimeout(300);
  expect(await count(app, "status")).toBe(before.status);
  await setHidden(app, false);
  await expect.poll(() => count(app, "branches")).toBe(before.branches + 1);
  await app.page.waitForTimeout(300);
  expect(await count(app, "status")).toBe(before.status + 1);
});
