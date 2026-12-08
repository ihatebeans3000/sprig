// Writes latest.json, the file the updater reads, from the signed update files in a folder:
//   node manifest.mjs <version> <notes file> <download base URL> <folder>
// Each "Sprig_<version>_<...>.sig" next to an update file becomes one platform; files of other versions are ignored.
// A platform whose build failed is simply left out.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const PLATFORMS = [
  [/_aarch64\.app\.tar\.gz$/, "darwin-aarch64"],
  [/_x64\.app\.tar\.gz$/, "darwin-x86_64"],
  [/_x64-setup\.exe$/, "windows-x86_64"],
];

const [version, notesFile, base, dir] = process.argv.slice(2);
if (!dir) throw new Error("usage: manifest.mjs <version> <notes file> <download base URL> <folder>");

const platforms = {};
for (const sig of readdirSync(dir).filter((f) => f.startsWith(`Sprig_${version}_`) && f.endsWith(".sig"))) {
  const file = sig.slice(0, -".sig".length);
  const platform = PLATFORMS.find(([pattern]) => pattern.test(file))?.[1];
  if (!platform) continue;
  platforms[platform] = { signature: readFileSync(join(dir, sig), "utf8").trim(), url: `${base.replace(/\/$/, "")}/${file}` };
}
if (Object.keys(platforms).length === 0) throw new Error(`no update files with signatures in ${dir}`);

const manifest = { version, notes: readFileSync(notesFile, "utf8").trim(), pub_date: new Date().toISOString(), platforms };
writeFileSync(join(dir, "latest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`latest.json: ${version} for ${Object.keys(platforms).join(", ")}`);
