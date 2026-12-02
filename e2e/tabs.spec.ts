// Repository tabs reorder by dragging (or Move left / Move right); the order is saved.
import { expect, test, type App } from "./app";

const names = (app: App) => app.page.locator(".repo-tab .repo-tab__name").allTextContents();
const savedTabs = async (app: App) => {
  const saves = await app.argsOf("save_settings");
  return (saves.at(-1)?.settings as { repoTabs?: string[] } | undefined)?.repoTabs?.map((p) => p.split("/").pop());
};

async function dragTab(app: App, name: string, dx: number) {
  const box = await app.page.locator(".repo-tab", { hasText: name }).boundingBox();
  if (!box) throw new Error(`no tab ${name}`);
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await app.page.mouse.move(x, y);
  await app.page.mouse.down();
  for (let step = 1; step <= 10; step++) await app.page.mouse.move(x + (dx * step) / 10, y);
  await app.page.mouse.up();
}

test("dragging a tab past another reorders them and saves the order", async ({ app }) => {
  expect(await names(app)).toEqual(["field-notes", "billing-service", "search-filter"]);
  const width = (await app.page.locator(".repo-tab").first().boundingBox())?.width ?? 0;
  await dragTab(app, "field-notes", width * 1.2);
  await expect.poll(() => names(app)).toEqual(["billing-service", "field-notes", "search-filter"]);
  await expect.poll(() => savedTabs(app)).toEqual(["billing-service", "field-notes", "search-filter"]);
  await expect(app.page.locator(".repo-tab--active")).toContainText("field-notes");
});

test("a drag doesn't open the dragged tab, a short move is still a click", async ({ app }) => {
  const width = (await app.page.locator(".repo-tab").first().boundingBox())?.width ?? 0;
  await dragTab(app, "search-filter", -width * 2.2);
  await expect.poll(() => names(app)).toEqual(["search-filter", "field-notes", "billing-service"]);
  expect((await app.argsOf("open_repo")).some((a) => String(a.path).endsWith("search-filter"))).toBe(false);
  await dragTab(app, "billing-service", 2);
  await expect.poll(async () => (await app.argsOf("open_repo")).some((a) => String(a.path).endsWith("billing-service"))).toBe(true);
});

test("Move left and Move right in a tab's menu", async ({ app }) => {
  await app.page.locator(".repo-tab", { hasText: "search-filter" }).click({ button: "right" });
  await app.page.locator(".ctxmenu__item", { hasText: "Move left" }).click();
  await expect.poll(() => names(app)).toEqual(["field-notes", "search-filter", "billing-service"]);
  await app.page.locator(".repo-tab", { hasText: "field-notes" }).click({ button: "right" });
  await expect(app.page.locator(".ctxmenu__item", { hasText: "Move left" })).toBeDisabled();
});

test("while dragging, the tab follows the pointer and the one it passed steps aside", async ({ app }) => {
  const box = await app.page.locator(".repo-tab", { hasText: "field-notes" }).boundingBox();
  if (!box) throw new Error("no tab");
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await app.page.mouse.move(x, y);
  await app.page.mouse.down();
  for (let step = 1; step <= 8; step++) await app.page.mouse.move(x + (box.width * 1.3 * step) / 8, y);
  await expect(app.page.locator(".tabbar--dragging")).toHaveCount(1);
  expect(await app.page.evaluate(() => window.getSelection()?.toString() ?? "")).toBe("");
  // app.shot parks the mouse first, which would move the tab; this one is taken with the pointer still held.
  await expect(app.page).toHaveScreenshot("tab-dragging.png");
  await app.page.mouse.up();
});
