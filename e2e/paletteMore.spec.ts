// Search everywhere (⌘T): each group shows its best few; a group with more matches ends in a "N more" row that
// shows the next ones in place and keeps the palette open. Commits read from git ask for the next step too.
import { expect, test, type App } from "./app";

async function search(app: App, text: string) {
  await app.page.keyboard.press("Meta+t");
  await app.page.keyboard.type(text);
}

const titles = (app: App, hasText: string) => app.page.locator(".pitem__title", { hasText });

test("a group with more matches than shown ends in a more row that shows them in place", async ({ app }) => {
  await search(app, "dart");
  await expect(app.page.locator(".pitem--more")).toHaveText("1 more file");
  await expect(titles(app, ".dart")).toHaveCount(8);
  await app.shot("palette-more");
  await app.page.locator(".pitem--more").click();
  await expect(titles(app, ".dart")).toHaveCount(9);
  await expect(app.page.locator(".pitem--more")).toHaveCount(0);
  await expect(app.page.locator(".palette__input input")).toBeFocused();
});

test("↵ on a commits more row shows the next ones and asks git for one step further", async ({ app }) => {
  await search(app, "minji");
  const more = app.page.locator(".pitem--more", { hasText: "commits" });
  await expect(more).toHaveText("50+ more commits");
  await expect(app.page.locator(".pitem__detail", { hasText: "Minji Park" })).toHaveCount(6);
  await app.page.keyboard.press("ArrowUp");
  await expect(app.page.locator(".palette__footer")).toContainText("show more");
  await app.page.keyboard.press("Enter");
  await expect(app.page.locator(".pitem__detail", { hasText: "Minji Park" })).toHaveCount(56);
  await expect(app.page.locator(".palette")).toBeVisible();
  await expect.poll(async () => (await app.argsOf("search_commits")).at(-1)?.limit).toBe(106);
  await expect(more).toHaveText("50+ more commits");
});

test("a new query starts with the short lists again", async ({ app }) => {
  await search(app, "dart");
  await app.page.locator(".pitem--more").click();
  await expect(titles(app, ".dart")).toHaveCount(9);
  await app.page.keyboard.type("x");
  await app.page.keyboard.press("Backspace");
  await expect(titles(app, ".dart")).toHaveCount(8);
});
