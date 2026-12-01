// Author pictures: a new face is a blank circle until it is known whether there is a picture, then the picture alone or
// the initials, never initials first that turn into a picture.
import { expect, test, type App } from "./app";

/** Left half white, right half clear: initials or a color under the picture would show through. */
const HALF_CLEAR_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="4" height="8" fill="#fff"/></svg>';
const GITHUB_BY_EMAIL = /^https:\/\/avatars\.githubusercontent\.com\/u\/e\?email=/;

/** Reopens the app so every face is new, with GitHub (the last source; Gravatar is unreachable here) answered by `answer`. */
async function reopenWithGithub(app: App, answer: () => Promise<{ status: number; body?: string }>) {
  await app.page.route("https://avatars.githubusercontent.com/**", async (r) => {
    const { status, body } = await answer();
    await r.fulfill({ status, contentType: "image/svg+xml", body: body ?? "" });
  });
  await app.page.reload();
  await app.page.locator(".toolbar").waitFor();
}

test("a new face stays blank until its picture loads, then shows the picture alone", async ({ app }) => {
  let release = () => undefined as void;
  const held = new Promise<void>((done) => { release = done; });
  await reopenWithGithub(app, async () => { await held; return { status: 200, body: HALF_CLEAR_SVG }; });
  const { page } = app;
  await expect(page.locator(".avatar img").first()).toHaveAttribute("src", GITHUB_BY_EMAIL);
  await expect(page.locator(".avatar--blank").first()).toHaveText("");
  await expect(page.locator(".avatar--initials")).toHaveCount(0);
  release();
  await expect(page.locator(".avatar--blank")).toHaveCount(0);
  await expect(page.locator(".avatar--initials")).toHaveCount(0);
  for (const avatar of await page.locator(".avatar").all()) {
    await expect(avatar).toHaveText("");
    await expect(avatar).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  }
});

test("a face without a picture gets the initials", async ({ app }) => {
  await reopenWithGithub(app, async () => ({ status: 404 }));
  const { page } = app;
  await expect(page.locator(".avatar--blank")).toHaveCount(0);
  await expect(page.locator(".avatar img")).toHaveCount(0);
  await expect(page.locator(".avatar--initials").first()).toHaveText("MP");
});
