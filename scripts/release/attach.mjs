// Attaches this runner's build to the draft release: node attach.mjs <tag> <version>
// macOS: the DMG to install from and the signed update archive. The bundler names the archive Sprig.app.tar.gz on
// every Mac, so it gets the version and architecture added. Windows: the NSIS installer, which is the update too.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const [tag, version] = process.argv.slice(2);
if (!version) throw new Error("usage: attach.mjs <tag> <version>");
const BUNDLE = "src-tauri/target/release/bundle";
/** Only this version's files: a restored build cache can still hold an older installer next to the new one. */
const thisVersion = (file) => file.startsWith(`Sprig_${version}_`);

function macFiles() {
  const arch = process.arch === "arm64" ? "aarch64" : "x64";
  const archive = join(BUNDLE, "macos", `Sprig_${version}_${arch}.app.tar.gz`);
  copyFileSync(join(BUNDLE, "macos", "Sprig.app.tar.gz"), archive);
  copyFileSync(join(BUNDLE, "macos", "Sprig.app.tar.gz.sig"), `${archive}.sig`);
  const dmgs = readdirSync(join(BUNDLE, "dmg")).filter((f) => thisVersion(f) && f.endsWith(".dmg")).map((f) => join(BUNDLE, "dmg", f));
  return [...dmgs, archive, `${archive}.sig`];
}

function windowsFiles() {
  const dir = join(BUNDLE, "nsis");
  return readdirSync(dir).filter((f) => thisVersion(f) && (f.endsWith("-setup.exe") || f.endsWith("-setup.exe.sig"))).map((f) => join(dir, f));
}

const files = process.platform === "darwin" ? macFiles() : windowsFiles();
const missing = files.filter((f) => !existsSync(f));
if (files.length === 0 || missing.length > 0) throw new Error(`build files missing: ${missing.join(", ") || "none found"}`);
execFileSync("gh", ["release", "upload", tag, ...files, "--clobber"], { stdio: "inherit" });
console.log(`attached ${files.length} files to ${tag}`);
