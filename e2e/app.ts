// Shared setup for the golden tests. Every test gets a fresh page with a fixed clock (the mock's dates are computed
// from it), no network beyond the dev server, fonts loaded, and backend answers it can override on top of the dev
// server's mock backend. Overrides apply to calls made afterwards, so call refresh() to reload the app's data.
import { test as base, expect, type Page } from "@playwright/test";

/** 18:00 in Seoul. */
const NOW = new Date("2026-11-30T09:00:00Z");

/** value: answer this; error: fail with this message; patch: merge these fields into the mock's answer. */
export type Answer = { value: unknown } | { error: string } | { patch: Record<string, unknown> };

/** Wraps the mock backend so answers can be overridden and calls recorded (window.__e2e). */
function installOverrides() {
  type Internals = { invoke: (cmd: string, args?: unknown, o?: unknown) => Promise<unknown>; __e2e?: boolean };
  const w = window as unknown as { __TAURI_INTERNALS__: Internals; __e2e: { answers: Record<string, Answer>; calls: string[]; args: [string, unknown][] } };
  const internals = w.__TAURI_INTERNALS__;
  if (internals.__e2e) return;
  internals.__e2e = true;
  w.__e2e = { answers: {}, calls: [], args: [] };
  const original = internals.invoke.bind(internals);
  internals.invoke = (cmd, args, o) => {
    w.__e2e.calls.push(cmd);
    w.__e2e.args.push([cmd, args]);
    const a = w.__e2e.answers[cmd];
    if (!a) return original(cmd, args, o);
    if ("error" in a) return Promise.reject(a.error);
    if ("value" in a) return Promise.resolve(a.value);
    return original(cmd, args, o).then((v) => ({ ...(v as object), ...a.patch }));
  };
}

/** A font that failed to load would be drawn with a fallback and still match nothing; fail instead. */
async function expectFontsLoaded(page: Page) {
  const failed = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((f) => f.status === "error").map((f) => f.family);
  });
  expect(failed, "fonts that failed to load").toEqual([]);
}

export class App {
  constructor(readonly page: Page) {}

  async answer(answers: Record<string, Answer>) {
    await this.page.evaluate((a) => Object.assign((window as unknown as { __e2e: { answers: object } }).__e2e.answers, a), answers);
  }

  /** Sets a flag the dev server's mock reads (e.g. __mockConflict). */
  async flag(name: string, value: unknown) {
    await this.page.evaluate(([n, v]) => { (window as unknown as Record<string, unknown>)[n as string] = v; }, [name, value]);
  }

  /** Backend commands called since the page opened. */
  calls(): Promise<string[]> {
    return this.page.evaluate(() => (window as unknown as { __e2e: { calls: string[] } }).__e2e.calls.slice());
  }
  /** Arguments of each call to this command, in order. */
  argsOf(cmd: string): Promise<Record<string, unknown>[]> {
    return this.page.evaluate((c) => (window as unknown as { __e2e: { args: [string, Record<string, unknown>][] } }).__e2e.args
      .filter(([name]) => name === c).map(([, a]) => a), cmd);
  }

  /** Starts the app again with something set before its code runs (a mock flag the first backend call reads). */
  async restart(before: () => void) {
    await this.page.addInitScript(before);
    await this.page.reload();
    await this.page.waitForFunction(() => "__TAURI_INTERNALS__" in window);
    await this.page.evaluate(installOverrides);
  }

  /** ⌘R: the app reloads status, branches and the rest. */
  async refresh() {
    await this.page.keyboard.press("Meta+R");
    await this.page.waitForTimeout(400);
  }

  async view(name: "Changes" | "History" | "Files") {
    await this.page.locator(".side-nav__item", { hasText: name }).click();
  }

  async tool(name: string) {
    await this.page.locator(".toolbar button", { hasText: name }).first().click();
  }

  async dialogButton(label: string) {
    await this.page.locator(".dialog button", { hasText: new RegExp(`^${label}$`) }).click();
  }

  /** Waits until CodeMirror has highlighted the code (languages load lazily). */
  async editorReady() {
    await this.page.waitForFunction(() => [...document.querySelectorAll(".cm-line span")].some((s) => s.className.startsWith("ͼ")));
  }

  /**
   * Mouse parked off the content (no hover highlight left from the last click), fonts loaded. CodeMirror draws its own
   * blinking cursor, which the caret: "hide" setting doesn't reach, so it's hidden here.
   */
  async shot(name: string) {
    await this.page.mouse.move(1, 1);
    await this.page.addStyleTag({ content: ".cm-cursorLayer { visibility: hidden !important; }" });
    await expectFontsLoaded(this.page);
    await this.page.waitForFunction(() => [...document.images].every((i) => i.complete));
    await expect(this.page).toHaveScreenshot(`${name}.png`);
  }
}

/**
 * Anything the Content Security Policy refused, kept on the Node side so reloads don't lose it. The dev server sends no
 * policy; vite preview sends the app's (vite.config.ts), so running the suite against it tests the policy.
 */
async function watchPolicy(page: Page): Promise<string[]> {
  const refused: string[] = [];
  await page.exposeFunction("__cspRefused", (what: string) => { refused.push(what); });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) =>
      void (window as unknown as { __cspRefused: (w: string) => Promise<void> }).__cspRefused(`${e.violatedDirective} ${e.blockedURI.slice(0, 80)}${e.sample ? ` "${e.sample}"` : ""}`));
  });
  page.on("console", (m) => { if (/Content Security Policy/i.test(m.text())) refused.push(m.text().slice(0, 160)); });
  return refused;
}

export const test = base.extend<{ app: App }>({
  app: async ({ page, baseURL }, use) => {
    const refused = await watchPolicy(page);
    await page.route("**/*", (r) => (r.request().url().startsWith(baseURL ?? "") ? r.continue() : r.abort()));
    await page.clock.setFixedTime(NOW);
    await page.goto("/");
    await page.locator(".toolbar").waitFor();
    await page.evaluate(installOverrides);
    await use(new App(page));
    expect(refused, "refused by the Content Security Policy").toEqual([]);
  },
});

export { expect };
