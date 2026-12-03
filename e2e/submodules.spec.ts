// Submodules in the sidebar: state at a glance, double-click opens one (or sets it up), menus to update, add, remove.
import { expect, test, type App } from "./app";

const row = (app: App, path: string) => app.page.locator(".side-row", { hasText: path });

async function showSubmodules(app: App) {
  await app.flag("__mockSubmodules", true);
  await app.refresh();
  await app.page.locator(".side-section__toggle", { hasText: "Submodules" }).waitFor();
}

test("the submodule section shows each one's state", async ({ app }) => {
  await showSubmodules(app);
  await expect(row(app, "libs/charts")).toContainText("c4a1000");
  await expect(row(app, "third_party/sodium")).toContainText("moved, changes");
  await expect(row(app, "vendor/fonts")).toContainText("not set up");
  await app.page.locator(".sidebar__scroll").evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await app.shot("submodules");
});

test("double-click sets up a submodule that isn't, or opens one that is", async ({ app }) => {
  await showSubmodules(app);
  await row(app, "vendor/fonts").dblclick();
  await expect.poll(() => app.argsOf("update_submodules")).toEqual([{ repo: expect.any(String), path: "vendor/fonts" }]);
  await row(app, "libs/charts").dblclick();
  await expect.poll(async () => (await app.argsOf("open_repo")).at(-1)?.path).toMatch(/\/libs\/charts$/);
});

test("add a submodule: the folder follows the address", async ({ app }) => {
  await showSubmodules(app);
  await app.page.locator(".side-section__head", { hasText: "Submodules" }).click({ button: "right" });
  await app.page.locator(".ctxmenu__item", { hasText: "Add submodule" }).click();
  await app.page.locator(".dialog .field", { hasText: "Repository address" }).locator("input").fill("https://gitlab.example.com/group/maps-sdk.git");
  await expect(app.page.locator(".dialog .field", { hasText: "Folder" }).locator("input")).toHaveValue("maps-sdk");
  await app.dialogButton("Add submodule");
  await expect.poll(() => app.argsOf("add_submodule")).toEqual([{ repo: expect.any(String), url: "https://gitlab.example.com/group/maps-sdk.git", path: "maps-sdk" }]);
});

test("remove a submodule after asking", async ({ app }) => {
  await showSubmodules(app);
  await row(app, "third_party/sodium").click({ button: "right" });
  await app.page.locator(".ctxmenu__item", { hasText: "Remove" }).click();
  await app.dialogButton("Remove");
  await expect.poll(() => app.argsOf("remove_submodule")).toEqual([{ repo: expect.any(String), path: "third_party/sodium" }]);
  await expect(app.page.locator(".toast")).toContainText("Removed third_party/sodium; its uncommitted files were copied.");
  await app.page.locator(".toast button", { hasText: "Restore" }).click();
  await expect.poll(() => app.calls()).toContain("restore_backup");
});

test("removing a clean submodule has nothing to restore", async ({ app }) => {
  await showSubmodules(app);
  await row(app, "libs/charts").click({ button: "right" });
  await app.page.locator(".ctxmenu__item", { hasText: "Remove" }).click();
  await app.dialogButton("Remove");
  await expect(app.page.locator(".toast")).toContainText("Removed libs/charts. Commit to record it.");
  await expect(app.page.locator(".toast button", { hasText: "Restore" })).toHaveCount(0);
});
