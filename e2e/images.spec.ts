// Image files in diffs: pictures before and after instead of "binary file", and an SVG's switch to its pictures.
import { expect, test, type App } from "./app";

const BANNER = "assets/legacy_banner.png";
const binaryDiff = (path: string, change: { newFile?: boolean; deletedFile?: boolean } = {}) =>
  ({ path, binary: true, newFile: false, deletedFile: false, truncated: false, hunks: [], ...change });

async function openChange(app: App, path: string) {
  await app.view("Changes");
  await app.page.locator(`.file[data-path='${path}']`).first().click();
}

test("a changed image shows before and after", async ({ app }) => {
  const hero = { path: "assets/hero.png", origPath: null, kind: "modified", conflict: null };
  await app.answer({ status: { patch: { unstaged: [hero] } }, diff_file: { value: binaryDiff(hero.path) } });
  await app.refresh();
  await openChange(app, hero.path);
  await expect(app.page.locator(".imgdiff img")).toHaveCount(2);
  await app.shot("image-diff");
});

test("a deleted image shows only before", async ({ app }) => {
  await openChange(app, BANNER);
  await expect(app.page.locator(".imgdiff img")).toHaveCount(1);
  await expect(app.page.locator(".imgdiff__col").nth(1)).toContainText("Not in this version.");
});

test("an svg keeps its text diff and switches to pictures", async ({ app }) => {
  const svg = { path: "assets/logo.svg", origPath: null, kind: "modified", conflict: null };
  const hunk = { header: "@@ -1 +1 @@", oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: [
    { kind: "del", oldNo: 1, newNo: null, text: '<circle r="20"/>', noNewline: false },
    { kind: "add", oldNo: null, newNo: 1, text: '<circle r="28"/>', noNewline: false }] };
  await app.answer({ status: { patch: { unstaged: [svg] } }, diff_file: { value: { ...binaryDiff(svg.path), binary: false, hunks: [hunk] } } });
  await app.refresh();
  await openChange(app, svg.path);
  await expect(app.page.locator(".diff__body .line--add")).toHaveCount(1);
  await app.page.locator(".imgtoggle button", { hasText: "Preview" }).click();
  await expect(app.page.locator(".imgdiff img")).toHaveCount(2);
  await app.shot("svg-preview");
});
