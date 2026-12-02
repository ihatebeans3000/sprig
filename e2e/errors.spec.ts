// How failures look.
import { test } from "./app";

const NO_ACCESS = "fatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists.";

test("push failed", async ({ app }) => {
  await app.answer({ push_branch: { error: NO_ACCESS } });
  await app.tool("Push");
  await app.dialogButton("Push");
  await app.page.getByText("Could not read from remote repository.").first().waitFor();
  await app.shot("push-failed");
});

test("push failed, full message", async ({ app }) => {
  await app.answer({ push_branch: { error: NO_ACCESS } });
  await app.tool("Push");
  await app.dialogButton("Push");
  await app.page.locator(".errorbar button", { hasText: "Details" }).click();
  await app.shot("push-failed-details");
});
