// Git Flow: set up the branch rules, start a feature, finish one.
import { expect, test, type App } from "./app";

const field = (app: App, label: string) => app.page.locator(".dialog .field", { hasText: label }).locator("select, input");
const check = (app: App, label: string) => app.page.locator(".dialog .check", { hasText: label }).locator("input");

async function runCommand(app: App, text: string) {
  await app.page.keyboard.press("Meta+t");
  await app.page.keyboard.type(text);
  await app.page.keyboard.press("Enter");
}

test("set up: branch rules with main and develop", async ({ app }) => {
  await expect(app.page.locator(".tool", { hasText: "Git Flow" })).toHaveCount(0);
  await runCommand(app, "Git Flow: set up");
  await expect(app.page.locator(".dialog__title")).toHaveText("Set up Git Flow");
  await expect(field(app, "Production releases branch")).toHaveValue("main");
  await expect(field(app, "Next release development branch")).toHaveValue("develop");
  await expect(app.page.locator(".dialog__note")).toHaveText("develop doesn't exist yet: it is made from main.");
  await field(app, "Version tag prefix").fill("v");
  await app.shot("flow-setup");
  await app.dialogButton("Save");
  await expect.poll(async () => (await app.argsOf("flow_init"))[0]?.config).toEqual(
    { main: "main", develop: "develop", feature: "feature/", release: "release/", hotfix: "hotfix/", versionTag: "v" });
});

test("start a feature from the toolbar's Git Flow menu", async ({ app }) => {
  await app.flag("__mockFlow", true);
  await app.refresh();
  await app.page.locator(".tool", { hasText: "Git Flow" }).click();
  const items = app.page.locator(".ctxmenu__item");
  await expect(items.filter({ hasText: "Finish" }).first()).toHaveText("Finish feature/offline-sync…");
  await items.filter({ hasText: "Start feature" }).click();
  await field(app, "Feature name").fill("offline-banner");
  await expect(app.page.locator(".dialog__note")).toHaveText("Makes feature/offline-banner from develop and switches to it.");
  await app.dialogButton("Start feature");
  await expect.poll(() => app.argsOf("flow_start")).toEqual([{ repo: expect.any(String), kind: "feature", name: "offline-banner", startAt: "develop" }]);
});

test("finish a feature from its branch menu, rebased first", async ({ app }) => {
  await app.flag("__mockFlow", true);
  await app.refresh();
  await app.page.locator(".side-row--current", { hasText: "offline-sync" }).click({ button: "right" });
  await app.page.locator(".ctxmenu__item", { hasText: "Finish feature/offline-sync" }).click();
  await check(app, "Rebase on develop").check();
  await expect(app.page.locator(".dialog__note")).toContainText("Replays feature/offline-sync on develop, then merges it into develop");
  await app.shot("flow-finish");
  await app.dialogButton("Finish feature");
  await expect.poll(async () => (await app.argsOf("flow_finish"))[0]).toMatchObject(
    { branch: "feature/offline-sync", options: { tagMessage: "", deleteBranch: true, noFf: true, rebase: true } });
  await expect(app.page.locator(".toast")).toContainText("Finished feature/offline-sync: merged into develop.");
});

test("a commit's Git Flow submenu starts a feature at it and finishes the branch it is on", async ({ app }) => {
  await app.flag("__mockFlow", true);
  await app.refresh();
  const tip = app.page.locator(".commit.commit--head");
  const oid = await tip.locator(".commit__oid").textContent();
  await tip.click({ button: "right" });
  await app.page.locator(".ctxmenu__item", { hasText: /^Git Flow$/ }).hover();
  await expect(app.page.locator(".ctxmenu__item", { hasText: "Finish feature/offline-sync…" })).toBeVisible();
  await app.shot("flow-commit-menu");
  await app.page.locator(".ctxmenu__item", { hasText: "Start feature here…" }).click();
  await app.page.locator(".dialog .field", { hasText: "Feature name" }).locator("input").fill("from-here");
  await expect(app.page.locator(".dialog__note")).toContainText(`from ${oid} (this commit)`);
  await app.dialogButton("Start feature");
  await expect.poll(async () => (await app.argsOf("flow_start"))[0]?.startAt).toMatch(new RegExp(`^${oid}`));
});

test("a commit counts as on a flow branch only if the branch it started from doesn't have it", async ({ app }) => {
  const result = await app.page.evaluate(async () => {
    // The dev server serves the source modules, so the page can import the function itself.
    const modulePath = "/src/lib/flowGraph.ts";
    const { flowBranchesWith } = (await import(/* @vite-ignore */ modulePath)) as typeof import("../src/lib/flowGraph");
    const c = (oid: string, parents: string[]) => ({ oid, parents, refs: [], authorName: "", authorEmail: "", authorTime: 0, subject: oid });
    const commits = [c("f2", ["f1"]), c("d2", ["d1"]), c("f1", ["d1"]), c("h1", ["m1"]), c("d1", ["m1"]), c("m1", [])];
    const b = (name: string, oid: string) => ({ name, oid, remote: false, current: false, upstream: null, track: null, committedAt: 0 });
    const branches = [b("develop", "d2"), b("main", "m1"), b("feature/x", "f2"), b("hotfix/1.0.1", "h1")];
    const flow = { main: "main", develop: "develop", feature: "feature/", release: "release/", hotfix: "hotfix/", versionTag: "" };
    return ["f1", "d1", "h1", "m1"].map((oid) => flowBranchesWith(commits, branches, flow, oid));
  });
  expect(result).toEqual([["feature/x"], [], ["hotfix/1.0.1"], []]);
});

test("a hotfix goes back into the one open release branch, otherwise into develop", async ({ app }) => {
  const result = await app.page.evaluate(async () => {
    const modulePath = "/src/lib/flowTypes.ts";
    const { backMergeTarget } = (await import(/* @vite-ignore */ modulePath)) as typeof import("../src/lib/flowTypes");
    const flow = { main: "main", develop: "develop", feature: "feature/", release: "release/", hotfix: "hotfix/", versionTag: "" };
    const one = ["main", "develop", "release/2.4", "release-notes", "hotfix/2.3.1"];
    const two = [...one, "release/2.5"];
    return [backMergeTarget(flow, "hotfix", one), backMergeTarget(flow, "release", one), backMergeTarget(flow, "hotfix", two)];
  });
  expect(result).toEqual(["release/2.4", "develop", "develop"]);
});
