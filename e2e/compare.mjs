// Before/after against an older commit: serves that commit's app from a throwaway copy on port 1430, takes the
// screenshots there as "before", then compares the current tree against them. The committed goldens are not touched.
// usage: node e2e/compare.mjs <commit> [name]   then: pnpm exec playwright show-report e2e/reviews/<name>
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const PORT = 1430;
const repo = resolve(import.meta.dirname, "..");
const playwright = join(repo, "node_modules/.bin/playwright");

/** The commit's files in a temp folder, sharing this repo's node_modules (Vite is allowed to serve from there). */
function checkOut(commit, dir) {
  const tar = execFileSync("git", ["archive", "--format=tar", commit], { cwd: repo, maxBuffer: 1 << 30 });
  execFileSync("tar", ["-x", "-C", dir], { input: tar });
  symlinkSync(join(repo, "node_modules"), join(dir, "node_modules"));
  const config = join(dir, "vite.config.ts");
  const text = readFileSync(config, "utf8");
  const patched = text
    .replace("defineConfig(() => ({\n", `defineConfig(() => ({\n  cacheDir: ${JSON.stringify(join(dir, ".vite-cache"))},\n`)
    .replace("  server: {\n", `  server: {\n    fs: { allow: ${JSON.stringify([dir, join(repo, "node_modules")])} },\n`);
  if (patched === text) throw new Error("vite.config.ts no longer looks as expected; update e2e/compare.mjs");
  writeFileSync(config, patched);
}

async function waitForServer(url) {
  for (let i = 0; i < 60; i++) {
    const ok = await fetch(url).then((r) => r.ok, () => false);
    if (ok) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${url} did not come up`);
}

const run = (args, env) => spawnSync(playwright, args, { cwd: repo, stdio: "inherit", env: { ...process.env, ...env } }).status;

async function main() {
  const [commit, name = `vs-${commit}`] = process.argv.slice(2);
  if (!commit) throw new Error("usage: node e2e/compare.mjs <commit> [name]");
  const dir = mkdtempSync(join(tmpdir(), "sprig-before-"));
  const golden = join(dir, "golden");
  checkOut(commit, dir);
  const server = spawn(join(repo, "node_modules/.bin/vite"), ["--port", String(PORT), "--strictPort"], { cwd: dir, stdio: "ignore" });
  try {
    await waitForServer(`http://localhost:${PORT}/`);
    console.log(`\n== before: ${commit} (screens its build can't reach show up as new)\n`);
    run(["test", "--update-snapshots=all", "--reporter=list"], { SPRIG_URL: `http://localhost:${PORT}`, SPRIG_GOLDEN: golden });
    console.log("\n== after: this tree\n");
    const status = run(["test"], { SPRIG_GOLDEN: golden, SPRIG_REPORT: `e2e/reviews/${name}` });
    console.log(`\nReport: pnpm exec playwright show-report e2e/reviews/${name}${status ? "" : "  (no screen changed)"}`);
  } finally {
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
