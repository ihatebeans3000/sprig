// Author pictures: once a picture loads it stands alone, with no initials or colored circle left under it.
import { expect, test } from "./app";

/** Left half white, right half clear: initials or a color under the picture would show through. */
const HALF_CLEAR_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="4" height="8" fill="#fff"/></svg>';

test("a loaded author picture leaves no initials or color behind it", async ({ app }) => {
  const { page } = app;
  await page.route("https://avatars.githubusercontent.com/**", (r) => r.fulfill({ contentType: "image/svg+xml", body: HALF_CLEAR_SVG }));
  await page.reload();
  await page.locator(".toolbar").waitFor();
  // Gravatar is unreachable here, so the picture comes from the last source: GitHub by commit email.
  await expect(page.locator(".avatar img").first()).toHaveAttribute("src", /^https:\/\/avatars\.githubusercontent\.com\/u\/e\?email=/);
  // Every row of the same person, not only the first avatar to load the picture.
  await expect(page.locator(".avatar:has(img)")).not.toHaveCount(0);
  await page.waitForFunction(() => [...document.querySelectorAll(".avatar img")].every((i) => (i as HTMLImageElement).complete));
  for (const avatar of await page.locator(".avatar:has(img)").all()) {
    await expect(avatar).toHaveText("");
    await expect(avatar).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  }
});
