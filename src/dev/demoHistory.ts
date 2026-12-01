// Mock commit graph for the dev server. Simulates creating branches, committing and merging into main (deterministic).
import type { Branch, Commit, CommitRef } from "@/lib/types";

interface Draft {
  oid: string;
  parents: string[];
  subject: string;
}

const SUBJECTS = [
  "Retry failed uploads with exponential backoff", "Remove duplicate toggle from notification settings screen", "Store sync jobs in SQLite instead of memory",
  "Fix crash when the queue is empty on cold start", "Don't wait for the server response when saving settings", "Bump sqflite to 2.4.1",
  "Add QueueStore tests for document replacement", "Show sync status in the toolbar", "Stop retrying when the login session expires",
  "Extract retry policy into its own class", "Use monotonic clock for backoff timers", "Add reset button to search filter",
];
const FEATURES = ["feature/search-filter", "chore/deps", "team/fix/login-timeout", "team/feature/push-badge", "release/2.4"];
const AUTHORS = ["Minji Park", "Daniel Cho", "Sora Kim", "Jae Lee"];

function makeRandom(seed: number) {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

function oidOf(n: number): string {
  const mix = ((n + 1) * 2654435761) >>> 0;
  return `${mix.toString(16).padStart(8, "0")}${n.toString(16).padStart(32, "0")}`;
}

class HistoryDraft {
  drafts: Draft[] = [];
  heads = new Map<string, string>();
  add(parents: string[], subject: string): string {
    const oid = oidOf(this.drafts.length);
    this.drafts.push({ oid, parents, subject });
    return oid;
  }
  commitOn(branch: string, subject: string) {
    this.heads.set(branch, this.add([this.heads.get(branch) ?? ""].filter(Boolean), subject));
  }
  merge(branch: string) {
    const main = this.heads.get("main") ?? "";
    if (this.heads.get(branch) !== main) this.heads.set("main", this.add([main, this.heads.get(branch) ?? ""], `Merge branch '${branch}'`));
    this.heads.delete(branch);
  }
}

function step(h: HistoryDraft, rand: () => number, i: number) {
  const open = [...h.heads.keys()].filter((k) => k !== "main");
  const r = rand();
  const fresh = FEATURES.find((f) => !h.heads.has(f));
  if (r < 0.1 && open.length < 3 && fresh) h.heads.set(fresh, h.heads.get("main") ?? "");
  else if (r < 0.2 && open.length > 0) h.merge(open[Math.floor(rand() * open.length)]);
  else {
    const targets = ["main", ...open];
    h.commitOn(targets[Math.floor(rand() * targets.length)], SUBJECTS[i % SUBJECTS.length]);
  }
}

function buildDraft(total: number): HistoryDraft {
  const h = new HistoryDraft();
  const rand = makeRandom(11);
  h.commitOn("main", "Initial commit");
  for (let i = 0; h.drafts.length < total - 8; i++) step(h, rand, i);
  h.heads.set("fix/duplicate-notifications", h.heads.get("main") ?? "");
  h.commitOn("fix/duplicate-notifications", "Stop sending duplicate notifications");
  h.heads.set("feature/offline-sync", h.heads.get("main") ?? "");
  ["Add offline queue", "Store sync jobs in SQLite instead of memory", "Retry failed uploads with exponential backoff"]
    .forEach((s) => h.commitOn("feature/offline-sync", s));
  return h;
}

export const HEAD_BRANCH = "feature/offline-sync";
const draft = buildDraft(640);
/** Commits for the mock stashes to sit on: the checked-out branch's tip and the commit before main's tip. */
export const STASH_BASES = { head: draft.heads.get(HEAD_BRANCH) ?? "", main: draft.drafts.find((d) => d.oid === draft.heads.get("main"))?.parents[0] ?? "" };
const parentOf = (oid: string) => draft.drafts.find((d) => d.oid === oid)?.parents[0] ?? oid;
export const REMOTE_HEADS: Record<string, string> = {
  "origin/main": draft.heads.get("main") ?? "",
  [`origin/${HEAD_BRANCH}`]: parentOf(parentOf(draft.heads.get(HEAD_BRANCH) ?? "")),
  "company/main": parentOf(draft.heads.get("main") ?? ""),
};
export const DEMO_TAGS = [{ name: "v2.3.0", oid: draft.drafts.filter((d) => d.parents.length > 1).at(-3)?.oid ?? "" }];

function refsOf(oid: string): CommitRef[] {
  const local = [...draft.heads].filter(([, o]) => o === oid).map(([name]): CommitRef => ({ name, kind: name === HEAD_BRANCH ? "head" : "branch" }));
  const remote = Object.entries(REMOTE_HEADS).filter(([, o]) => o === oid).map(([name]): CommitRef => ({ name, kind: "remote" }));
  const tags = DEMO_TAGS.filter((t) => t.oid === oid).map((t): CommitRef => ({ name: t.name, kind: "tag" }));
  return [...local, ...remote, ...tags];
}

const now = Math.floor(Date.now() / 1000);
export const DEMO_COMMITS: Commit[] = [...draft.drafts].reverse().map((d, i) => ({
  oid: d.oid, parents: d.parents, refs: refsOf(d.oid), subject: d.subject,
  authorName: AUTHORS[i % AUTHORS.length], authorEmail: `${AUTHORS[i % AUTHORS.length].split(" ")[0].toLowerCase()}@example.com`,
  authorTime: now - i * 5400 - 300,
}));

export function makeDemoBranches(): Branch[] {
  const track: Record<string, string> = { [HEAD_BRANCH]: "ahead 2", main: "behind 3" };
  const local = [...draft.heads].map(([name, oid], i): Branch => ({
    name, oid, remote: false, current: name === HEAD_BRANCH, upstream: track[name] ? `origin/${name}` : null,
    track: track[name] ?? null, committedAt: now - i * 3600,
  }));
  const remote = Object.entries(REMOTE_HEADS).map(([name, oid]): Branch => ({ name, oid, remote: true, current: false, upstream: null, track: null, committedAt: now }));
  return [...local, ...remote];
}
