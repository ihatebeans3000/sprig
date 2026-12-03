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

test("the commit filter's x sits in the middle of the field", async ({ app }) => {
  await app.page.keyboard.press("Meta+F");
  await app.page.locator(".cfilter__input").fill("3583");
  const mid = (sel: string) => app.page.locator(sel).evaluate((el) => { const r = el.getBoundingClientRect(); return Math.round((r.top + r.height / 2) * 2) / 2; });
  expect(await mid(".cfilter .chip__x svg")).toBe(await mid(".cfilter"));
});

test("the detail's close button stays at the top right while the info scrolls", async ({ app }) => {
  await app.page.locator(".commit").nth(1).click();
  const band = app.page.locator(".cdetail");
  await band.evaluate((el) => (el as HTMLElement).style.setProperty("--detail-info-height", "90px"));
  const info = app.page.locator(".info");
  const close = app.page.locator(".info__close");
  const before = await close.boundingBox();
  expect(await info.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await info.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await expect(close).toBeInViewport();
  expect((await close.boundingBox())?.y).toBe(before?.y);
  await close.click();
  await expect(app.page.locator(".cdetail")).toHaveCount(0);
});

test("Reset is one submenu with soft, mixed and hard", async ({ app }) => {
  await app.page.locator(".commit").nth(3).click({ button: "right" });
  const items = app.page.locator(".ctxmenu__item");
  await expect(items.filter({ hasText: /here \((soft|mixed|hard)\)/ })).toHaveCount(0);
  await items.filter({ hasText: /^Reset .* here$/ }).hover();
  await expect(items.filter({ hasText: /^(Soft|Mixed|Hard) / })).toHaveText(["Soft (keep changes staged)…", "Mixed (keep changes unstaged)…", "Hard (discard changes)…"]);
  await app.shot("reset-submenu");
  await items.filter({ hasText: "Hard (discard changes)…" }).click();
  await expect(app.page.locator(".dialog__title")).toContainText("(hard)?");
  await app.dialogButton("Cancel");
  expect(await app.calls()).not.toContain("reset_to");
});
