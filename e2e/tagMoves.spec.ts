// A server made a tag again on another commit: fetch is done and says so, "Review…" shows both commits, and confirming
// takes the server's copy of the tag.
import { expect, test, type App } from "./app";

const TAG = "v1.5.1-rc.1+burnin.1";
const MOVED = { summary: "", movedTags: [{ remote: "avalon", tag: TAG }] };

async function fetchNow(app: App) {
  await app.page.locator(".toolbar button", { hasText: "Fetch" }).click();
  await app.page.locator(".dialog button", { hasText: "Fetch" }).click();
}

test("a moved tag: fetch says so, Review shows both sides, and confirming takes the server's", async ({ app }) => {
  await app.answer({ fetch: { value: MOVED } });
  await fetchNow(app);
  const toast = app.page.locator(".toast");
  await expect(toast).toContainText(`Fetched. avalon has tag ${TAG} on another commit.`);
  await toast.locator(".toast__action", { hasText: "Review…" }).click();
  const dialog = app.page.locator(".dialog");
  await expect(dialog).toContainText(`Use avalon's ${TAG}?`);
  await expect(dialog).toContainText("Yours:");
  await expect(dialog).toContainText("avalon's:");
  await app.shot("tag-moved-review");
  await dialog.locator("button", { hasText: "Use avalon's tag" }).click();
  await expect.poll(async () => (await app.argsOf("replace_moved_tags"))[0]?.moved).toEqual(MOVED.movedTags);
  await expect(toast).toContainText(`${TAG} now matches avalon.`);
});

test("a commit only the tag held is called out, and the button warns", async ({ app }) => {
  await app.answer({
    fetch: { value: MOVED },
    describe_moved_tags: { value: [{ remote: "avalon", tag: TAG, local: { oid: "4399".padEnd(40, "0"), subject: "old" }, server: null, isKept: false }] },
  });
  await fetchNow(app);
  await app.page.locator(".toast__action", { hasText: "Review…" }).click();
  const dialog = app.page.locator(".dialog");
  await expect(dialog).toContainText("43990000 is on no branch or other tag here, so it won't be kept.");
  await expect(dialog).toContainText("avalon's: couldn't be checked");
  await expect(dialog.locator(".btn--danger")).toHaveText("Use avalon's tag");
});

test("a plain fetch still says what git said", async ({ app }) => {
  await fetchNow(app);
  await expect(app.page.locator(".toast")).toContainText("Fetched. Already up to date.");
  await expect(app.page.locator(".toast__action")).toHaveCount(0);
});
