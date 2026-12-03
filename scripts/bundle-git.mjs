// Puts a portable git in src-tauri/target/bundled-git/git for the macOS app (tauri.conf.json bundle.macOS.files).
// Sprig runs it only on a Mac that has no git, after asking. The release is pinned and checked against its sha256;
// a finished copy for the same release is reused. Elsewhere than macOS this does nothing.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RELEASE = "https://github.com/desktop/dugite-native/releases/download/v2.56.1";
const PINS = {
  arm64: { file: "dugite-native-v2.56.1-238326e-macOS-arm64.lzma", sha256: "56e8b6535106a25595d2680d55e151b58b6e98f2cf9a532db92dbaa7d6315ba4" },
  x64: { file: "dugite-native-v2.56.1-238326e-macOS-x64.lzma", sha256: "64fa2ba6db721dfcba894ce300f7d2796f4893ceded7681c74106c04ec0edb47" },
};
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../src-tauri/target/bundled-git");
const TARGET = join(OUT, "git");
const MARKER = join(TARGET, ".sprig-bundle");

/** The release's Git Credential Manager (a .NET app with its own window) and Microsoft's scalar: Sprig uses neither.
 *  Folders other than mergetools hold the credential manager's translations. */
function isUnused(name, isDir) {
  if (isDir) return name !== "mergetools";
  return /^git-credential-manager|\.(dll|dylib|json|pdb)$/.test(name) || ["createdump", "uninstall.sh", "NOTICE", "scalar"].includes(name);
}

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

async function download(pin) {
  const path = join(OUT, "download", pin.file);
  if (existsSync(path) && sha256(path) === pin.sha256) return path;
  mkdirSync(dirname(path), { recursive: true });
  const res = await fetch(`${RELEASE}/${pin.file}`);
  if (!res.ok) throw new Error(`download failed: ${res.status} ${pin.file}`);
  writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  if (sha256(path) !== pin.sha256) throw new Error(`checksum mismatch for ${pin.file}`);
  return path;
}

function trim(root) {
  const core = join(root, "libexec/git-core");
  for (const entry of readdirSync(core, { withFileTypes: true })) {
    if (isUnused(entry.name, entry.isDirectory())) rmSync(join(core, entry.name), { recursive: true, force: true });
  }
  rmSync(join(root, "bin/scalar"), { force: true });
}

/** Apple's keychain helper from the developer tools this Mac builds with, byte for byte (its signature stays valid). */
function keychainHelper() {
  const dirs = [];
  try { dirs.push(execFileSync("/usr/bin/xcode-select", ["-p"], { encoding: "utf8" }).trim()); } catch { /* none selected */ }
  dirs.push("/Library/Developer/CommandLineTools");
  const found = dirs.map((d) => join(d, "usr/libexec/git-core/git-credential-osxkeychain")).find((p) => existsSync(p));
  if (!found) throw new Error("git-credential-osxkeychain not found: install the Command Line Tools on the build Mac");
  return found;
}

/** Tokens go in the macOS keychain, as with Apple's git. Only this git reads this file; ~/.gitconfig is left alone. */
function addKeychain(root) {
  const helper = join(root, "libexec/git-core/git-credential-osxkeychain");
  copyFileSync(keychainHelper(), helper);
  chmodSync(helper, 0o755);
  const config = join(root, "etc/gitconfig");
  const note = "\n# Added by Sprig: tokens go in the macOS keychain, as with Apple's git.\n[credential]\n\thelper = osxkeychain\n";
  writeFileSync(config, readFileSync(config, "utf8") + note);
}

async function main() {
  if (process.platform !== "darwin") return console.log("bundle-git: not macOS, nothing to do");
  const pin = PINS[process.arch];
  if (!pin) throw new Error(`bundle-git: no pinned release for ${process.arch}`);
  if (existsSync(MARKER) && readFileSync(MARKER, "utf8") === pin.sha256) return console.log("bundle-git: up to date");
  const archive = await download(pin);
  const staging = join(OUT, "staging");
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: true });
  execFileSync("/usr/bin/tar", ["-xf", archive, "-C", staging]);
  trim(staging);
  addKeychain(staging);
  writeFileSync(join(staging, ".sprig-bundle"), pin.sha256);
  rmSync(TARGET, { recursive: true, force: true });
  renameSync(staging, TARGET);
  console.log(`bundle-git: ${pin.file} ready in ${TARGET}`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
