// Graph lane colors: a palette chosen in Settings > Theme recolors the graph and the branch labels.
import { expect, test } from "./app";

test("the Spectrum palette recolors the lanes", async ({ app }) => {
  const { page } = app;
  await page.getByRole("button", { name: "Settings" }).click();
  await page.locator(".settings__tab", { hasText: "Theme" }).click();
  await page.locator(".graph-palette", { hasText: "Spectrum" }).click();
  await expect(page.locator(".graph-palette--active")).toContainText("Spectrum");
  await app.shot("spectrum-palette");
  await page.keyboard.press("Escape");
  // The checked-out branch's row sits on the first lane: the palette's first color in a dark theme.
  const head = page.locator(".commit.commit--head");
  await expect(head).toHaveCSS("--row-lane", "#f28b1f");
});
