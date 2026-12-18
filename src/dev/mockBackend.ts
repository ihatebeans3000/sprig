// Mock backend for the browser dev server only. Not attached inside Tauri.
import { emit } from "@tauri-apps/api/event";
import { mockIPC } from "@tauri-apps/api/mocks";
import { DEMO_COMMITS, DEMO_TAGS, makeDemoBranches } from "@/dev/demoHistory";
import { fileHandlers } from "@/dev/mockFiles";
import { conflictFileFor, recoverHandlers, withMockConflict } from "@/dev/mockRecover";
import { switchHandlers } from "@/dev/mockSwitch";
import { imageDiffFor, imageHandlers } from "@/dev/mockImages";
import { signInHandlers } from "@/dev/mockSignIn";
import {
  demoAccounts, demoCommitFiles, demoDiff, demoMainStash, demoRecent, demoRepo, demoSettings, demoStashes, demoStatus, demoTracked,
} from "@/dev/fixtures";
import type { Commit } from "@/lib/types";

type Args = Record<string, unknown>;

/** For measuring: set window.__mockDetached = true in the console to simulate a detached HEAD (5th commit). */
const isDetached = () => (window as unknown as { __mockDetached?: boolean }).__mockDetached === true;
/** window.__mockLaunchers = true: VS Code, Android Studio, iTerm and Xcode are installed (simple drawn icons). */
const hasLaunchers = () => (window as unknown as { __mockLaunchers?: boolean }).__mockLaunchers === true;
/** window.__mockNoGit = true: this machine has no git, so the app asks for it before anything else. */
const hasNoGit = () => (window as unknown as { __mockNoGit?: boolean }).__mockNoGit === true;
const NO_GIT = { source: "none", path: null, version: null, error: "Git isn't installed.", canInstallTools: true };
const appIcon = (color: string, letter: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="14" fill="${color}"/><text x="32" y="42" font-size="30" text-anchor="middle" fill="white" font-family="sans-serif">${letter}</text></svg>`)}`;
const DEMO_LAUNCHERS = [
  { id: "vscode", name: "VS Code", kind: "editor", icon: appIcon("#2f80ed", "C") },
  { id: "android-studio", name: "Android Studio", kind: "ide", icon: appIcon("#3ddc84", "A") },
  { id: "xcode", name: "Xcode", kind: "ide", icon: appIcon("#1c7cf4", "X") },
  { id: "iterm", name: "iTerm", kind: "terminal", icon: appIcon("#222222", ">") },
];
/** window.__mockGone = [paths]: those repository folders are gone (deleted or moved). */
const gone = () => (window as unknown as { __mockGone?: string[] }).__mockGone ?? [];
const forgotten = new Set<string>();
/** window.__mockSubmodules = true gives the repository three submodules: set up, moved with changes, not set up. */
/** window.__mockPrepared = "…": the message git prepared for the next commit (after a squash merge). */
const preparedMessage = () => (window as unknown as { __mockPrepared?: string }).__mockPrepared ?? null;
const hasSubmodules = () => (window as unknown as { __mockSubmodules?: boolean }).__mockSubmodules === true;
/** window.__mockTheme = "paper": the saved settings use that theme preset (README screenshots). */
const themeOverride = () => {
  const theme = (window as unknown as { __mockTheme?: string }).__mockTheme;
  return theme ? { theme } : {};
};
const DEMO_SUBMODULES = [
  { name: "libs/charts", path: "libs/charts", url: "https://github.com/example/charts.git", recorded: "c4a1".padEnd(40, "0"), current: "c4a1".padEnd(40, "0"), state: "ok", hasChanges: false },
  { name: "third_party/sodium", path: "third_party/sodium", url: "https://github.com/example/sodium.git", recorded: "5d10".padEnd(40, "0"), current: "5d2f".padEnd(40, "0"), state: "moved", hasChanges: true },
  { name: "vendor/fonts", path: "vendor/fonts", url: "git@gitlab.example.com:design/fonts.git", recorded: "f017".padEnd(40, "0"), current: null, state: "uninitialized", hasChanges: false },
];
/** window.__mockMainStash = true adds a second stash, further down main. */
const hasMainStash = () => (window as unknown as { __mockMainStash?: boolean }).__mockMainStash === true;

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** With rev, start from that commit; with path, fake it by picking only a few. */
function demoLog(a: Args): Commit[] {
  const rev = typeof a.rev === "string" ? a.rev : null;
  let list = DEMO_COMMITS;
  if (rev) {
    const at = list.findIndex((c) => c.oid === rev || c.refs.some((r) => r.name === rev));
    list = at >= 0 ? list.slice(at) : [];
  }
  if (typeof a.path === "string") list = list.filter((_, i) => i % 9 === 0);
  return list.slice(Number(a.skip), Number(a.skip) + Number(a.limit));
}

function demoSearch(a: Args): Commit[] {
  const q = String(a.query ?? "").toLowerCase();
  return DEMO_COMMITS.filter((c) => c.subject.toLowerCase().includes(q) || c.oid.startsWith(q) || c.authorName.toLowerCase().includes(q)).slice(0, Number(a.limit ?? 30));
}

let isCloneCancelled = false;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Fake clone: emits percentage events for each phase, fails sign-in if the URL contains "private", stops when cancelled. */
async function fakeClone(a: Args): Promise<string> {
  isCloneCancelled = false;
  for (const phase of ["Counting objects", "Compressing objects", "Receiving objects", "Resolving deltas"]) {
    for (let percent = 0; percent <= 100; percent += 20) {
      if (isCloneCancelled) throw new Error("Clone cancelled.");
      if (String(a.url).includes("private") && phase === "Receiving objects") throw new Error("Couldn't sign in to this server. Add an account for it in Settings > Accounts, or use an SSH address.");
      await emit("clone-progress", { phase, percent, line: `${phase}: ${percent}%` });
      await wait(60);
    }
  }
  return `${String(a.parent)}/${String(a.name)}`;
}

const readHandlers: Record<string, (args: Args) => unknown> = {
  recent_repos: () => demoRecent.filter((p) => !forgotten.has(p)),
  forget_repo: (a) => { forgotten.add(String(a.path)); return demoRecent.filter((p) => !forgotten.has(p)); },
  missing_repos: (a) => (a.paths as string[]).filter((p) => gone().includes(p)),
  open_repo: (a) => {
    const path = String(a.path ?? demoRepo.root);
    if (gone().includes(path)) throw new Error(`${path} is not a git repository.`);
    return { ...demoRepo, root: path, name: path.split("/").pop() ?? demoRepo.name };
  },
  status: () => withMockConflict(isDetached() ? { ...demoStatus, head: { ...demoStatus.head, branch: null, detached: true, oid: DEMO_COMMITS[4].oid, upstream: null, ahead: 0, behind: 0 } } : demoStatus),
  branches: () => makeDemoBranches(),
  tags: () => DEMO_TAGS,
  stashes: () => (hasMainStash() ? [...demoStashes, demoMainStash] : demoStashes),
  submodules: () => (hasSubmodules() ? DEMO_SUBMODULES : []),
  list_launchers: () => (hasLaunchers() ? DEMO_LAUNCHERS : []),
  remotes: () => [{ name: "origin", url: "git@github.com:demo/field-notes.git" }, { name: "company", url: "https://git.example.co/mobile/apps/field-notes.git" }],
  worktrees: () => [
    { path: demoRepo.root, branch: "feature/offline-sync", head: "", isMain: true, isLocked: false, isPrunable: false },
    { path: "/Users/demo/dev/field-notes-worktrees/search-filter", branch: "feature/search-filter", head: makeDemoBranches().find((b) => b.name === "feature/search-filter")?.oid ?? "", isMain: false, isLocked: false, isPrunable: false },
  ],
  discover_repos: () => ["/Users/demo/dev/billing-service", "/Users/demo/dev/design-tokens", "/Users/demo/dev/field-notes"],
  email_hash: (a) => sha256Hex(String(a.email ?? "").trim().toLowerCase()),
  diff_file: () => demoDiff,
  log: (a) => demoLog(a).map((c) => (isDetached() && c.oid === DEMO_COMMITS[4].oid ? { ...c, refs: [{ name: "HEAD", kind: "detached" as const }, ...c.refs] } : c)),
  commit_files: () => demoCommitFiles,
  range_files: () => demoCommitFiles,
  range_stats: () => [{ path: "lib/sync/queue_store.dart", additions: 40, deletions: 12 }, { path: "lib/sync/retry_policy.dart", additions: 64, deletions: 0 }, { path: "test/sync/queue_store_test.dart", additions: 9, deletions: 3 }],
  range_diff: () => demoDiff,
  commit_details: (a) => ({
    committerName: "GitHub", committerEmail: "noreply@github.com", committerTime: Math.floor(Date.now() / 1000) - 3000,
    message: `${DEMO_COMMITS.find((c) => c.oid === a.oid)?.subject ?? ""}\n\nThe queue keeps one job per document so a slow network\ndoes not replay stale edits. Fixes #43472, see\nhttps://example.com/design/offline-sync for the plan.\n\n- Replace jobs for the same document\n  instead of appending them\n- Clear only finished jobs\n\n    await queue.push(job);`,
    stats: [
      { path: "lib/sync/queue_store.dart", additions: 18, deletions: 6 },
      { path: "lib/sync/retry_policy.dart", additions: 64, deletions: 0 },
      { path: "test/sync/queue_store_test.dart", additions: 3, deletions: 2 },
    ],
  }),
  commit_diff: () => demoDiff,
  commit_message: (a) => `${DEMO_COMMITS.find((c) => c.oid === a.oid)?.subject ?? ""}\n\nThe queue keeps one job per document so a slow network\ndoes not replay stale edits.`,
  prepared_message: preparedMessage,
  tracked_files: () => demoTracked,
  search_commits: demoSearch,
  identity: (a) => (a.scope === "global" ? { name: "Minji Park", email: "minji@example.com" } : { name: "", email: "" }),
  credential_helper: () => "osxkeychain",
  get_settings: () => ({ ...demoSettings, ...themeOverride() }),
  git_info: () => (hasNoGit() ? NO_GIT : { source: "path", path: "/usr/bin/git", version: "git version 2.50.1", error: null, canInstallTools: false }),
  install_command_line_tools: () => null,
  command_line_tools_installer_open: () => false,
  app_version: () => ({ version: "0.2.0", releaseBuild: true }),
  ready_update: () => null,
  check_update: () => ({ state: "upToDate" }),
  install_update: () => null,
  list_accounts: () => demoAccounts,
  list_account_repos: async () => {
    await wait(300);
    const names = ["field-notes", "field-notes-site", "billing-service", "design-tokens", "sprig-docs", "android-sdk", "ios-sdk", "webrtc-bridge", "release-tools", "dotfiles"];
    return names.map((n, i) => ({
      fullName: `${i % 3 === 0 ? "minji-park" : "demo-org"}/${n}`, description: i % 2 ? null : `Demo repository ${n.replace(/-/g, " ")}`,
      isPrivate: i % 4 === 1, httpsUrl: `https://github.com/demo-org/${n}.git`, sshUrl: `git@github.com:demo-org/${n}.git`,
      updatedAt: new Date(Date.now() - i * 36e5 * 7).toISOString(),
    }));
  },
  "plugin:dialog|open": () => demoRepo.root,
};

const writeHandlers: Record<string, (args: Args) => unknown> = {
  save_settings: (a) => a.settings,
  clone_repo: fakeClone,
  cancel_clone: () => { isCloneCancelled = true; return true; },
  add_account: (a) => [...demoAccounts, a.account],
  remove_account: () => [],
  verify_account: (a) => ({ username: String((a.account as { username?: string })?.username || "minji-park"), name: "Minji Park", avatar: null }),
  commit: () => "f".repeat(40),
  fetch: () => ({ summary: "Already up to date.", movedTags: [] }),
  describe_moved_tags: (a) => (a.moved as { remote: string; tag: string }[]).map((m) => ({
    ...m, local: { oid: DEMO_COMMITS[40].oid, subject: DEMO_COMMITS[40].subject }, server: { oid: DEMO_COMMITS[2].oid, subject: DEMO_COMMITS[2].subject }, isKept: true,
  })),
  pull: () => "Already up to date.",
  push: () => "Everything up-to-date",
  push_branch: () => "Everything up-to-date",
};

const SILENT = ["replace_moved_tags", "stage", "unstage", "discard", "apply_hunk", "apply_lines", "resolve_conflict", "abort_operation", "continue_operation",
  "create_branch", "delete_branch", "remove_worktree", "rename_branch", "merge_branch", "create_tag",
  "delete_tag", "stash_save", "stash_drop", "cherry_pick", "revert_commit", "reset_to", "set_identity",
  "watch_repo", "unwatch_repo", "open_file", "reveal_file", "author_avatar", "add_remote", "edit_remote", "remove_remote", "cherry_pick_many", "revert_many", "delete_remote_tracking", "delete_all_remote_tracking", "delete_remote_branch", "prune_remote", "push_tag", "delete_remote_tag", "pull_from", "update_submodules", "add_submodule", "open_difftool", "open_with"];
// Patches: a format-patch file of two commits, applied cleanly.
/** window.__mockFlow = true: Git Flow is set up (main, develop, feature/, release/, hotfix/, tags v…). */
const FLOW = { main: "main", develop: "develop", feature: "feature/", release: "release/", hotfix: "hotfix/", versionTag: "v" };
const hasFlow = () => (window as unknown as { __mockFlow?: boolean }).__mockFlow === true;
const flowHandlers: Record<string, (a: Args) => unknown> = {
  flow_config: () => (hasFlow() ? FLOW : null),
  flow_start: (a) => `${FLOW[a.kind as "feature" | "release" | "hotfix"]}${String(a.name)}`,
  flow_finish: () => ({ mergedInto: ["develop"], tag: null, deleted: true }),
  flow_init: () => null,
};
const patchHandlers: Record<string, (a: Args) => unknown> = { inspect_patch: () => ({ files: ["lib/sync/queue_store.dart", "test/sync/queue_store_test.dart"], commits: 2 }), apply_patch: () => ({ conflicts: [] }) };

/** For measuring: set e.g. window.__mockLatency = { commit_diff: 60 } in the console to delay replies to just that command. */
function delayed(cmd: string, answer: () => unknown): unknown {
  const ms = (window as unknown as { __mockLatency?: Record<string, number> }).__mockLatency?.[cmd] ?? 0;
  return ms > 0 ? new Promise((resolve) => setTimeout(() => resolve(answer()), ms)) : answer();
}

export function installMockBackend() {
  mockIPC((cmd, payload) => {
    const args = (payload ?? {}) as Args;
    const conflict = cmd === "read_file" ? conflictFileFor(args) : cmd === "diff_file" ? imageDiffFor(args) : undefined;
    if (conflict) return conflict;
    const handle = flowHandlers[cmd] ?? patchHandlers[cmd] ?? imageHandlers[cmd] ?? switchHandlers[cmd] ?? recoverHandlers[cmd] ?? readHandlers[cmd] ?? writeHandlers[cmd] ?? fileHandlers[cmd] ?? signInHandlers[cmd];
    if (handle) return delayed(cmd, () => handle(args));
    if (SILENT.includes(cmd)) return null;
    throw new Error(`mock: unknown command ${cmd}`);
  }, { shouldMockEvents: true });
}
