// Tags: delete one here and, if checked, on remotes too (fetch would bring it back otherwise); push one from its menu or
// right when it is made.
import { expect, test, type App } from "./app";

const TAG = "v2.3.0";

async function openTagMenu(app: App) {
  await app.page.locator(".side-section__toggle", { hasText: "Tags" }).click();
  await app.page.locator(".side-row", { hasText: TAG }).click({ button: "right" });
}

const commandsOf = async (app: App, names: string[]) => (await app.calls()).filter((c) => names.includes(c));

test("deleting a tag offers to delete it on each remote", async ({ app }) => {
  await openTagMenu(app);
  await app.page.locator(".ctxmenu__item", { hasText: "Delete tag" }).click();
  const boxes = app.page.locator(".dialog__choices .check");
  await expect(boxes).toHaveText(["Also delete it on origin", "Also delete it on company"]);
  await boxes.filter({ hasText: "origin" }).locator("input").check();
  await app.shot("tag-delete");
  await app.dialogButton("Delete tag");
  await expect.poll(() => commandsOf(app, ["delete_remote_tag", "delete_tag"])).toEqual(["delete_remote_tag", "delete_tag"]);
});

test("a tag deleted here only leaves the remotes alone", async ({ app }) => {
  await openTagMenu(app);
  await app.page.locator(".ctxmenu__item", { hasText: "Delete tag" }).click();
  await app.dialogButton("Delete tag");
  await expect.poll(() => commandsOf(app, ["delete_remote_tag", "delete_tag"])).toEqual(["delete_tag"]);
});

test("a tag's menu pushes it to a remote, after asking", async ({ app }) => {
  await openTagMenu(app);
  await app.page.locator(".ctxmenu__item", { hasText: "Push to origin" }).click();
  await expect(app.page.locator(".dialog__title")).toHaveText(`Push tag ${TAG} to origin?`);
  await app.dialogButton("Push tag");
  await expect.poll(() => commandsOf(app, ["push_tag"])).toEqual(["push_tag"]);
});

test("a new tag can be pushed right away", async ({ app }) => {
  await app.page.locator(".commit").nth(2).click({ button: "right" });
  await app.page.locator(".ctxmenu__item", { hasText: "New tag here" }).click();
  await app.page.locator(".dialog input.input").fill("v9.9.9");
  await app.page.locator(".dialog .check", { hasText: "Push it to origin" }).locator("input").check();
  await app.dialogButton("Create tag");
  await expect.poll(() => commandsOf(app, ["create_tag", "push_tag"])).toEqual(["create_tag", "push_tag"]);
});
