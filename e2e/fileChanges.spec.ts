// Files view: lines changed since the last commit get a bar beside them; clicking one shows the last commit's lines,
// with previous / next change and revert. In the demo, queue_store.dart gained a doc comment, changed maxRetries from 3
// to 5 and dropped a _notify() call since the last commit.
import { expect, test, type App } from "./app";

async function openFile(app: App, name: string) {
  await app.page.keyboard.press("Meta+t");
  await app.page.keyboard.type(name);
  await expect(app.page.locator(".palette__list")).toContainText(name);
  await app.page.keyboard.press("Enter");
  await app.page.locator(".cm-editor").waitFor();
  await app.editorReady();
}

const bar = (app: App, kind: "added" | "modified" | "removed") => app.page.locator(`.cm-changes-gutter .cm-change--${kind}`);
const peek = (app: App) => app.page.locator(".cm-peek");
const peekButton = (app: App, label: string) => peek(app).getByRole("button", { name: label });

test("a changed file marks its added, changed and removed lines", async ({ app }) => {
  await openFile(app, "queue_store.dart");
  await expect(bar(app, "added")).toHaveCount(1);
  await expect(bar(app, "modified")).toHaveCount(1);
  await expect(bar(app, "removed")).toHaveCount(1);
});

test("clicking a bar shows the last commit's lines under the change", async ({ app }) => {
  await openFile(app, "queue_store.dart");
  await bar(app, "modified").click();
  await expect(peek(app).locator(".cm-peek__summary")).toHaveText("Changed since the last commit · 2 of 3");
  await expect(peek(app).locator(".cm-peek__old")).toHaveText("  static const maxRetries = 3;");
  await expect(peek(app).locator(".cm-peek__gone")).toHaveText("3");
  await app.shot("file-change-peek");
  await app.page.keyboard.press("Escape");
  await expect(peek(app)).toHaveCount(0);
});

test("previous and next walk through the changes", async ({ app }) => {
  await openFile(app, "queue_store.dart");
  await bar(app, "added").click();
  await expect(peek(app).locator(".cm-peek__old")).toHaveText("These lines are new.");
  await expect(peekButton(app, "Previous change")).toBeDisabled();
  await peekButton(app, "Next change").click();
  await peekButton(app, "Next change").click();
  await expect(peek(app).locator(".cm-peek__summary")).toHaveText("Removed since the last commit · 3 of 3");
  await expect(peek(app).locator(".cm-peek__old")).toHaveText("    _notify();");
  await expect(peekButton(app, "Next change")).toBeDisabled();
  await peekButton(app, "Previous change").click();
  await expect(peek(app).locator(".cm-peek__summary")).toContainText("2 of 3");
});

test("revert puts the old lines back as an edit that can be undone", async ({ app }) => {
  await openFile(app, "queue_store.dart");
  await bar(app, "modified").click();
  await peekButton(app, "Revert to the lines in the last commit").click();
  await expect(app.page.locator(".cm-content")).toContainText("maxRetries = 3;");
  await expect(bar(app, "modified")).toHaveCount(0);
  await expect(peek(app)).toHaveCount(0);
  await expect(app.page.locator(".filebar__dirty")).toBeVisible();
  await app.page.locator(".cm-line", { hasText: "class QueueStore" }).click();
  await app.page.keyboard.press("Meta+z");
  await expect(app.page.locator(".cm-content")).toContainText("maxRetries = 5;");
  await expect(bar(app, "modified")).toHaveCount(1);
});

test("typing marks the line right away", async ({ app }) => {
  await openFile(app, "main.dart");
  await expect(app.page.locator(".cm-changes-gutter")).toHaveCount(1);
  await expect(app.page.locator(".cm-change")).toHaveCount(0);
  await app.page.locator(".cm-line", { hasText: "class QueueStore" }).click();
  await app.page.keyboard.press("End");
  await app.page.keyboard.type(" // edited");
  await expect(bar(app, "modified")).toHaveCount(1);
  await app.page.keyboard.press("Enter");
  await app.page.keyboard.type("// new line");
  await expect(app.page.locator(".cm-change")).toHaveCount(2);
});

test("a file the last commit doesn't have shows no bars", async ({ app }) => {
  await app.view("Files");
  const tree = app.page.locator(".file-tree");
  await tree.locator(".side-row--folder", { hasText: /^lib$/ }).click();
  await tree.locator(".side-row--folder", { hasText: /^sync$/ }).click();
  await tree.locator(".side-row", { hasText: "notes.md" }).click();
  await expect(app.page.locator(".cm-content")).toContainText("Field notes");
  await expect(app.page.locator(".cm-changes-gutter")).toHaveCount(1);
  await expect(app.page.locator(".cm-change")).toHaveCount(0);
});

test("right-clicking a bar doesn't open it", async ({ app }) => {
  await openFile(app, "queue_store.dart");
  await bar(app, "modified").click({ button: "right" });
  await expect(peek(app)).toHaveCount(0);
});
