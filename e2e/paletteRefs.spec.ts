// Search everywhere (⌘T): ↵ on a branch shows only that branch's history with its tip selected, from either history
// scope. And a "go to this commit" that switches to all branches waits for them, instead of searching the commits of the
// view it is leaving (which once showed "From <hash>" when the commit wasn't on the current branch).
import { expect, test, type App } from "./app";

const BRANCH = "feature/search-filter";

async function chooseBranch(app: App) {
  await app.page.keyboard.press("Meta+t");
  await app.page.keyboard.type(BRANCH);
  await expect(app.page.locator(".pitem--active")).toContainText(BRANCH);
  await app.page.keyboard.press("Enter");
}

async function expectOnlyBranch(app: App) {
  await expect(app.page.locator(".historybar .chip")).toHaveText(`Only ${BRANCH}`);
  await expect.poll(async () => (await app.argsOf("log")).at(-1)?.rev).toBe(BRANCH);
  await expect(app.page.locator(".commit--selected")).toHaveCount(1);
  await expect(app.page.locator(".commit").first()).toHaveClass(/commit--selected/);
}

test("↵ on a branch shows only its history with its tip selected", async ({ app }) => {
  await chooseBranch(app);
  await expectOnlyBranch(app);
});

test("it does the same from the current branch view", async ({ app }) => {
  await app.page.getByRole("button", { name: "Current branch", exact: true }).click();
  await chooseBranch(app);
  await expectOnlyBranch(app);
});

/** The current branch's history: a short one (all of it read) without the branch's tip. */
async function shortCurrentBranch(app: App, without: string) {
  await app.page.evaluate((oid) => {
    type Invoke = (cmd: string, args?: Record<string, unknown>, o?: unknown) => Promise<unknown>;
    const internals = (window as unknown as { __TAURI_INTERNALS__: { invoke: Invoke } }).__TAURI_INTERNALS__;
    const inner = internals.invoke.bind(internals);
    internals.invoke = async (cmd, args, o) => {
      const res = await inner(cmd, args, o);
      const isCurrent = cmd === "log" && args?.all === false && !args.rev && !args.path;
      return isCurrent ? (res as { oid: string }[]).filter((c) => c.oid !== oid).slice(0, 20) : res;
    };
  }, without);
}

test("clicking a branch off the current branch selects its commit among all branches", async ({ app }) => {
  const tip = await app.page.evaluate(async (name) => {
    const internals = (window as unknown as { __TAURI_INTERNALS__: { invoke: (cmd: string, a: unknown) => Promise<{ name: string; oid: string }[]> } }).__TAURI_INTERNALS__;
    return (await internals.invoke("branches", { repo: "/Users/demo/dev/field-notes" })).find((b) => b.name === name)?.oid ?? "";
  }, BRANCH);
  await shortCurrentBranch(app, tip);
  await app.page.getByRole("button", { name: "Current branch", exact: true }).click();
  await expect.poll(() => app.page.locator(".commit").count()).toBeLessThan(25); // 20 and the stash row
  await app.page.locator(".side-row", { hasText: "search-filter" }).filter({ has: app.page.locator(".icon") }).last().click();
  await expect(app.page.getByRole("button", { name: "All branches", exact: true })).toHaveClass(/seg--active/);
  await expect(app.page.locator(".historybar .chip")).toHaveCount(0);
  await expect(app.page.locator(".commit--selected")).toContainText(BRANCH);
});
