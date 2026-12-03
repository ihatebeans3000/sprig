// Writes the release version into package.json, src-tauri/Cargo.toml and src-tauri/tauri.conf.json (in the CI
// checkout only; the repository keeps its own version, the tag is what counts).
import { readFileSync, writeFileSync } from "node:fs";

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) throw new Error(`usage: set-version.mjs <major.minor.patch>, got ${version}`);

function rewrite(path, from, to) {
  const text = readFileSync(path, "utf8");
  if (!from.test(text)) throw new Error(`no version found in ${path}`);
  writeFileSync(path, text.replace(from, to));
}

rewrite("package.json", /"version": "[^"]+"/, `"version": "${version}"`);
rewrite("src-tauri/tauri.conf.json", /"version": "[^"]+"/, `"version": "${version}"`);
rewrite("src-tauri/Cargo.toml", /^version = "[^"]+"/m, `version = "${version}"`);
console.log(`version set to ${version}`);
