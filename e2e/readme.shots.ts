// The README screenshots, from the mock repository (made-up people, commits and code): pnpm readme:shots.
// Each one is the app at 2x as in the macOS window (room for the traffic lights), framed with drawn traffic lights,
// round corners and a shadow on a transparent background, and saved to docs/readme/.
import { test, type App } from "./app";

const OUT = "docs/readme";
const W = 1280;
const H = 800;
const PAD = 48;
const LIGHTS = ["#ff5f57", "#febc2e", "#28c840"];

function frameHtml(png: string, isLight: boolean): string {
  const edge = isLight ? "rgba(0,0,0,.10)" : "rgba(255,255,255,.12)";
  const lights = LIGHTS.map((c) => `<i style="background:${c}"></i>`).join("");
  return `<style>
    html, body { margin: 0; background: transparent; }
    .win { position: absolute; left: ${PAD}px; top: ${PAD}px; width: ${W}px; height: ${H}px; border-radius: 12px; overflow: hidden;
      box-shadow: 0 0 0 .5px rgba(0,0,0,.55), 0 14px 36px rgba(0,0,0,.28), 0 3px 10px rgba(0,0,0,.16); }
    .win img { display: block; width: 100%; height: 100%; }
    .win::after { content: ""; position: absolute; inset: 0; border-radius: 12px; box-shadow: inset 0 0 0 1px ${edge}; }
    .lights { position: absolute; left: 18px; top: 14px; display: flex; gap: 8px; }
    .lights i { width: 12px; height: 12px; border-radius: 50%; box-shadow: inset 0 0 0 .5px rgba(0,0,0,.25); }
  </style><div class="win"><img src="data:image/png;base64,${png}"><div class="lights">${lights}</div></div>`;
}

/** As in the macOS app; mouse parked, fonts and pictures loaded, no blinking editor cursor. */
async function prepare(app: App) {
  await app.page.evaluate(() => document.documentElement.classList.add("is-mac-app"));
  await app.page.mouse.move(W - 1, H - 1);
  await app.page.addStyleTag({ content: ".cm-cursorLayer { visibility: hidden !important; }" });
  await app.page.evaluate(() => document.fonts.ready);
  await app.page.waitForFunction(() => [...document.images].every((i) => i.complete));
  await app.page.waitForTimeout(300);
}

async function save(app: App, name: string, isLight = false) {
  await prepare(app);
  const raw = await app.page.screenshot({ animations: "disabled", caret: "hide" });
  const frame = await app.page.context().newPage();
  await frame.setViewportSize({ width: W + PAD * 2, height: H + PAD * 2 });
  await frame.setContent(frameHtml(raw.toString("base64"), isLight));
  await frame.locator("img").evaluate((img: HTMLImageElement) => img.decode());
  await frame.screenshot({ path: `${OUT}/${name}.png`, omitBackground: true });
  await frame.close();
}

/** History with a commit open: the graph, its message, changed files and diff. */
async function openCommit(app: App) {
  await app.page.locator(".commit", { hasText: "Retry failed uploads with exponential backoff" }).first().click();
  await app.page.locator(".line--add, .line--del").first().waitFor();
}

test("history, dark", async ({ app }) => {
  await openCommit(app);
  await save(app, "history-dark");
});

test("history, light", async ({ app }) => {
  await app.restart(() => { (window as unknown as { __mockTheme: string }).__mockTheme = "paper"; });
  await app.page.locator(".toolbar").waitFor();
  await openCommit(app);
  await save(app, "history-light", true);
});

test("changes", async ({ app }) => {
  await app.view("Changes");
  await app.page.locator(".file[data-path]").first().click();
  await app.page.locator(".line--add, .line--del").first().waitFor();
  await save(app, "changes");
});

test("search everywhere", async ({ app }) => {
  await app.page.keyboard.press("Meta+t");
  await app.page.keyboard.type("queue");
  await app.page.locator(".palette__list .pitem").nth(4).waitFor();
  await save(app, "search");
});

test("files", async ({ app }) => {
  await app.view("Files");
  await app.page.locator(".file-tree .side-row--folder", { hasText: "lib" }).first().click();
  await app.page.locator(".file-tree .side-row:not(.side-row--folder)", { hasText: ".dart" }).first().click();
  await app.page.locator(".cm-editor").waitFor();
  await app.editorReady();
  await save(app, "files");
});

/** The branch's last three commits as the history shows them (the mock's own plan has placeholder hashes). */
const PLAN = {
  base: "5c857996".padEnd(40, "0"), isPushed: true,
  commits: [
    ["d563605a", "Add offline queue", "Sora Kim"],
    ["739ada0b", "Store sync jobs in SQLite instead of memory", "Daniel Cho"],
    ["11d253bc", "Retry failed uploads with exponential backoff", "Minji Park"],
  ].map(([oid, subject, author]) => ({ oid: oid.padEnd(40, "0"), subject, message: subject, author })),
};

test("edit history", async ({ app }) => {
  await app.answer({ rebase_plan: { value: PLAN } });
  await app.page.locator(".commit").nth(1).click({ button: "right" });
  await app.page.locator(".ctxmenu__item", { hasText: "Edit history from here" }).click();
  await app.page.locator(".rebase").waitFor();
  await save(app, "edit-history");
});
