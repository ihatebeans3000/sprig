// History behavior: Esc closes the commit detail, but leaves it alone while something else takes Esc.
import { expect, test, type App } from "./app";

const detail = (app: App) => app.page.locator(".historyview__split--open");

async function openDetail(app: App) {
  await app.page.locator(".commit").nth(1).click();
  await expect(detail(app)).toBeVisible();
}

test("Esc closes the commit detail", async ({ app }) => {
  await openDetail(app);
  await app.page.keyboard.press("Escape");
  await expect(detail(app)).toHaveCount(0);
});

test("Esc in the commit filter closes the filter, not the detail", async ({ app }) => {
  await openDetail(app);
  await app.page.keyboard.press("Meta+F");
  await expect(app.page.locator(".cfilter__input")).toBeFocused();
  await app.page.keyboard.press("Escape");
  await expect(app.page.locator(".cfilter")).toHaveCount(0);
  await expect(detail(app)).toBeVisible();
});

test("Esc with a menu open closes only the menu", async ({ app }) => {
  await openDetail(app);
  await app.page.locator(".commit").nth(1).click({ button: "right" });
  await expect(app.page.locator(".ctxmenu")).toBeVisible();
  await app.page.keyboard.press("Escape");
  await expect(app.page.locator(".ctxmenu")).toHaveCount(0);
  await expect(detail(app)).toBeVisible();
});

test("the sidebar toggle stays put when the sidebar collapses", async ({ app }) => {
  const before = await app.page.locator(".sidebar-toggle").first().boundingBox();
  await app.page.locator(".sidebar-toggle").first().click();
  await expect(app.page.locator(".sidebar")).toHaveCount(0);
  expect(await app.page.locator(".sidebar-toggle").first().boundingBox()).toEqual(before);
});
