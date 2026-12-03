// Updates from the release page: a toast once one is downloaded, and Settings > General for the version and a check.
import { expect, test, type App } from "./app";

const READY = { state: "ready", version: "0.3.0", notes: "Faster history" };

async function openGeneral(app: App) {
  await app.page.getByRole("button", { name: "Settings" }).click();
  await expect(app.page.locator(".settings")).toContainText("Updates");
}

test("a downloaded update offers a restart until it's taken", async ({ app }) => {
  await app.answer({ check_update: { value: READY } });
  const toast = app.page.locator(".toast");
  await expect(toast).toContainText("Sprig 0.3.0 is ready.", { timeout: 10_000 });
  await app.page.waitForTimeout(9_000); // longer than any toast that goes away by itself
  await expect(toast).toContainText("Sprig 0.3.0 is ready.");
  await toast.getByRole("button", { name: "Restart to update" }).click();
  await expect.poll(async () => (await app.argsOf("install_update")).length).toBe(1);
});

test("Settings shows the version, says why a check failed and restarts to update", async ({ app }) => {
  await openGeneral(app);
  const settings = app.page.locator(".settings");
  await expect(settings).toContainText("Sprig 0.2.0");
  await app.answer({ check_update: { value: { state: "failed", reason: "The release page couldn't be read (it may not be public yet)." } } });
  await settings.getByRole("button", { name: "Check now" }).click();
  await expect(settings).toContainText("Couldn't check for updates: The release page couldn't be read");
  await app.answer({ check_update: { value: READY } });
  await settings.getByRole("button", { name: "Check now" }).click();
  await expect(settings).toContainText("Sprig 0.3.0 is downloaded. It installs when Sprig restarts.");
  await settings.getByRole("button", { name: "Restart to update" }).click();
  await expect.poll(async () => (await app.argsOf("install_update")).length).toBe(1);
});

test("a build made on this computer says it doesn't update itself", async ({ app }) => {
  await app.answer({ app_version: { value: { version: "0.1.0", releaseBuild: false } } });
  await openGeneral(app);
  const settings = app.page.locator(".settings");
  await expect(settings).toContainText("Sprig 0.1.0, built on this computer.");
  await expect(settings.getByRole("button", { name: "Check now" })).toHaveCount(0);
  await expect(settings.getByRole("checkbox", { name: "Check for updates automatically" })).toHaveCount(0);
});
