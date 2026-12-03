// The next release version from the commits since the last v* tag: a breaking change ("feat!:" or
// "BREAKING CHANGE") raises the major, feat the minor, fix/refactor/perf the patch. Commits that change nothing
// shipped (docs, test, ci, chore, style, build) make no release. With no tag yet, the version in package.json is
// released as it is. Writes version, release (true/false) and notes to $GITHUB_OUTPUT, or prints them.
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";

const SHIPPED = { feat: "Features", fix: "Fixes", refactor: "Changes", perf: "Changes" };
const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

function lastTag() {
  try { return git("describe", "--tags", "--abbrev=0", "--match", "v[0-9]*"); } catch { return null; }
}

/** Subject and body of each commit since the tag (all commits without one). */
function commitsSince(tag) {
  const log = git("log", "--format=%s%x1f%b%x1e", tag ? `${tag}..HEAD` : "HEAD");
  return log.split("\x1e").map((c) => c.trim()).filter(Boolean).map((c) => {
    const [subject, body = ""] = c.split("\x1f");
    const m = /^(\w+)(\([^)]*\))?(!)?:\s*(.+)$/.exec(subject);
    return { subject, type: m?.[1] ?? "", text: m?.[4] ?? subject, breaking: Boolean(m?.[3]) || /BREAKING CHANGE/.test(body) };
  });
}

function bump(version, commits) {
  const [major, minor, patch] = version.split(".").map(Number);
  if (commits.some((c) => c.breaking)) return `${major + 1}.0.0`;
  if (commits.some((c) => c.type === "feat")) return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

/** Release notes: shipped commits grouped under Features, Fixes and Changes. */
function notes(commits) {
  const groups = {};
  for (const c of commits) (groups[SHIPPED[c.type]] ??= []).push(`- ${c.text}`);
  return ["Features", "Fixes", "Changes"].filter((g) => groups[g]).map((g) => `### ${g}\n${groups[g].join("\n")}`).join("\n\n");
}

function main() {
  const tag = lastTag();
  const commits = commitsSince(tag).filter((c) => c.type in SHIPPED || c.breaking);
  const current = JSON.parse(readFileSync("package.json", "utf8")).version;
  const release = tag === null || commits.length > 0;
  const version = tag === null ? current : bump(tag.slice(1), commits);
  const text = tag === null ? "First release." : notes(commits);
  const out = `version=${version}\nrelease=${release}\nnotes<<EOF_NOTES\n${text}\nEOF_NOTES\n`;
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, out);
  else process.stdout.write(out);
}

main();
