// Committing: ⌘↵ commits; ⌘⇧↵, or "Push too" ticked, pushes the branch right after.
import { expect, test, type App } from "./app";

async function typeMessage(app: App) {
  await app.view("Changes");
  await app.page.getByLabel("Commit message").fill("Keep the queue across restarts");
}
const order = async (app: App) => (await app.calls()).filter((c) => c === "commit" || c === "push" || c === "push_branch");

test("⌘↵ commits only", async ({ app }) => {
  await typeMessage(app);
  await app.page.keyboard.press("Meta+Enter");
  await expect.poll(() => order(app)).toEqual(["commit"]);
  await expect(app.page.locator(".toast")).toContainText("Committed.");
});

test("⌘⇧↵ commits, then pushes without another question", async ({ app }) => {
  await typeMessage(app);
  await app.page.keyboard.press("Meta+Shift+Enter");
  await expect.poll(() => order(app)).toEqual(["commit", "push"]);
  await expect(app.page.locator(".dialog")).toHaveCount(0);
});

test("with Push too ticked the button commits and pushes", async ({ app }) => {
  await typeMessage(app);
  await app.page.locator(".commitbox .check", { hasText: "Push too" }).locator("input").check();
  const button = app.page.locator(".commitbox .btn--primary");
  await expect(button).toHaveText(/^Commit \d+ & push$/);
  await app.shot("commit-and-push");
  await button.click();
  await expect.poll(() => order(app)).toEqual(["commit", "push"]);
});

test("after a squash merge the message git prepared fills the empty box once", async ({ app }) => {
  await app.view("Changes");
  const box = app.page.getByLabel("Commit message");
  await expect(box).toHaveValue("");
  await app.flag("__mockPrepared", "Squashed commit of the following:\n\n    Retry failed uploads");
  await app.refresh();
  await expect(box).toHaveValue("Squashed commit of the following:\n\n    Retry failed uploads");
  await box.fill("");
  await app.refresh();
  await expect(box).toHaveValue("");
  await box.fill("Retry failed uploads with backoff");
  await app.page.keyboard.press("Meta+Enter");
  await expect.poll(async () => (await app.argsOf("commit"))[0]?.message).toBe("Retry failed uploads with backoff");
});
