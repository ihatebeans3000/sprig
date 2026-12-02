// Registered repositories whose folder is gone stay listed, dimmed, until removed or located; any repository can be
// removed from Sprig (its files stay).
import { expect, test, type App } from "./app";

const BILLING = "/Users/demo/dev/billing-service";
const tab = (app: App, name: string) => app.page.locator(".repo-tab", { hasText: name });

/** Marks BILLING's folder as gone; the window coming back is when Sprig looks again. */
async function billingIsGone(app: App) {
  await app.flag("__mockGone", [BILLING]);
  await app.page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(tab(app, "billing-service")).toHaveClass(/repo-tab--missing/);
}

test("a gone repository's tab is dimmed; clicking it offers to remove it", async ({ app }) => {
  await billingIsGone(app);
  await app.shot("gone-tab");
  await tab(app, "billing-service").click();
  await expect(app.page.locator(".dialog__title")).toHaveText("billing-service isn't there anymore");
  await app.dialogButton("Continue");
  await expect(tab(app, "billing-service")).toHaveCount(0);
  await expect.poll(() => app.argsOf("forget_repo")).toEqual([{ path: BILLING }]);
});

test("or to locate it: the picked folder takes its tab", async ({ app }) => {
  await billingIsGone(app);
  await app.answer({ "plugin:dialog|open": { value: "/Users/demo/work/billing-service" } });
  await tab(app, "billing-service").click();
  await app.page.locator(".dialog .field", { hasText: "What to do" }).locator("select").selectOption("locate");
  await app.dialogButton("Continue");
  await expect(app.page.locator(".repo-tab").nth(1)).toHaveAttribute("title", /^\/Users\/demo\/work\/billing-service/);
  await expect(tab(app, "billing-service")).not.toHaveClass(/repo-tab--missing/);
  await expect.poll(() => app.argsOf("forget_repo")).toEqual([{ path: BILLING }]);
});

test("any repository can be removed from Sprig from its tab menu", async ({ app }) => {
  await tab(app, "search-filter").click({ button: "right" });
  await app.page.locator(".ctxmenu__item", { hasText: "Remove from Sprig" }).click();
  await expect(app.page.locator(".dialog__message")).toContainText("stays as it is on disk");
  await app.dialogButton("Remove");
  await expect(tab(app, "search-filter")).toHaveCount(0);
  await expect.poll(async () => (await app.argsOf("forget_repo")).length).toBe(1);
});

test("the welcome screen marks gone repositories and removes them all at once", async ({ app }) => {
  await app.flag("__mockGone", [BILLING]);
  await tab(app, "field-notes").click({ button: "right" });
  await app.page.locator(".ctxmenu__item", { hasText: "Close other tabs" }).click();
  await app.page.getByRole("button", { name: "Close field-notes" }).click();
  await expect(app.page.locator(".recent__item--missing")).toContainText("billing-service");
  await app.shot("welcome-gone");
  await app.page.getByRole("button", { name: "Remove missing (1)" }).click();
  await expect(app.page.locator(".recent__item", { hasText: "billing-service" })).toHaveCount(0);
});

test("at startup a gone last repository is skipped for the next tab", async ({ app }) => {
  await app.page.addInitScript(() => { (window as unknown as { __mockGone: string[] }).__mockGone = ["/Users/demo/dev/field-notes"]; });
  await app.page.reload();
  await app.page.locator(".toolbar").waitFor();
  await expect(app.page.locator(".repo-tab--active")).toContainText("billing-service");
  await expect(tab(app, "field-notes")).toHaveClass(/repo-tab--missing/);
  await expect(app.page.locator(".errorbar")).toHaveCount(0);
});
