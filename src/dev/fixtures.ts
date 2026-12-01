// Mock data for checking the UI on the dev server. Not included in the real app.
import { DEMO_COMMITS, HEAD_BRANCH, STASH_BASES } from "@/dev/demoHistory";
import { DEFAULT_SETTINGS } from "@/lib/apiApp";
import type { Account, FileChange, FileDiff, RepoInfo, Settings, StashEntry, Status } from "@/lib/types";

export const DEMO_ROOT = "/Users/demo/dev/field-notes";

export const demoRepo: RepoInfo = { root: DEMO_ROOT, name: "field-notes", isLinkedWorktree: false };

export const demoRecent = [DEMO_ROOT, "/Users/demo/dev/billing-service", "/Users/demo/dev/field-notes/.claude/worktrees/search-filter"];

export const demoStatus: Status = {
  head: { branch: HEAD_BRANCH, oid: DEMO_COMMITS.find((c) => c.refs.some((r) => r.kind === "head"))?.oid ?? "", detached: false, unborn: false, upstream: `origin/${HEAD_BRANCH}`, ahead: 2, behind: 0 },
  operation: null,
  conflicted: [],
  unstaged: [
    { path: "lib/sync/queue_store.dart", origPath: null, kind: "modified", conflict: null },
    { path: "lib/screens/settings/notification_settings.dart", origPath: null, kind: "modified", conflict: null },
    { path: "test/sync/queue_store_test.dart", origPath: null, kind: "untracked", conflict: null },
    { path: "assets/legacy_banner.png", origPath: null, kind: "deleted", conflict: null },
    { path: "lib/sync/backoff.dart", origPath: null, kind: "modified", conflict: null },
    { path: "lib/screens/settings/account_settings.dart", origPath: null, kind: "modified", conflict: null },
  ],
  staged: [
    { path: "lib/sync/retry_policy.dart", origPath: null, kind: "added", conflict: null },
    { path: "lib/sync/sync_service.dart", origPath: "lib/sync/sync_manager.dart", kind: "renamed", conflict: null },
  ],
};

export const demoDiff: FileDiff = {
  path: "lib/sync/queue_store.dart",
  binary: false,
  newFile: false,
  deletedFile: false,
  truncated: false,
  hunks: [
    {
      header: "@@ -18,9 +18,12 @@ class QueueStore {",
      lines: [
        { kind: "context", oldNo: 18, newNo: 18, text: "  final Database _db;", noNewline: false },
        { kind: "context", oldNo: 19, newNo: 19, text: "", noNewline: false },
        { kind: "del", oldNo: 20, newNo: null, text: "  Future<void> push(SyncJob job) async {", noNewline: false },
        { kind: "del", oldNo: 21, newNo: null, text: "    await _db.insert('jobs', job.toMap());", noNewline: false },
        { kind: "add", oldNo: null, newNo: 20, text: "  /// Replaces earlier jobs for the same document with the new one.", noNewline: false },
        { kind: "add", oldNo: null, newNo: 21, text: "  Future<void> push(SyncJob job) async {", noNewline: false },
        { kind: "add", oldNo: null, newNo: 22, text: "    await _db.delete('jobs', where: 'doc_id = ?', whereArgs: [job.docId]);", noNewline: false },
        { kind: "add", oldNo: null, newNo: 23, text: "    await _db.insert('jobs', job.toMap());", noNewline: false },
        { kind: "add", oldNo: null, newNo: 24, text: "    _changes.add(null);", noNewline: false },
        { kind: "context", oldNo: 22, newNo: 25, text: "  }", noNewline: false },
        { kind: "context", oldNo: 23, newNo: 26, text: "", noNewline: false },
        { kind: "context", oldNo: 24, newNo: 27, text: "  Future<List<SyncJob>> pending() async {", noNewline: false },
      ],
    },
    {
      header: "@@ -61,4 +64,4 @@ class QueueStore {",
      lines: [
        { kind: "context", oldNo: 61, newNo: 64, text: "  Future<void> clear() async {", noNewline: false },
        { kind: "del", oldNo: 62, newNo: null, text: "    await _db.delete('jobs');", noNewline: false },
        { kind: "add", oldNo: null, newNo: 65, text: "    await _db.delete('jobs', where: 'state = ?', whereArgs: ['done']);", noNewline: false },
        { kind: "context", oldNo: 63, newNo: 66, text: "  }", noNewline: true },
      ],
    },
  ],
};

/** On the checked-out branch's tip, made with -u (so with index and untracked commits). */
export const demoStashes: StashEntry[] = [
  { index: 0, oid: "5a5b".padEnd(40, "0"), createdAt: Math.floor(Date.now() / 1000) - 7200, message: "WIP on feature/offline-sync: notification settings experiment",
    parents: [STASH_BASES.head, "5a5c".padEnd(40, "0"), "5a5d".padEnd(40, "0")], authorName: "Minji Park", authorEmail: "minji@example.com" },
];
/** A second stash further down main, for the stash tests (answered in place of the list above). */
export const demoMainStash: StashEntry = { index: 1, oid: "5b5b".padEnd(40, "0"), createdAt: Math.floor(Date.now() / 1000) - 90000,
  message: "On main: lighter toolbar try", parents: [STASH_BASES.main, "5b5c".padEnd(40, "0")], authorName: "Daniel Cho", authorEmail: "daniel@example.com" };

export const demoCommitFiles: FileChange[] = [
  { path: "lib/sync/queue_store.dart", origPath: null, kind: "modified", conflict: null },
  { path: "lib/sync/retry_policy.dart", origPath: null, kind: "added", conflict: null },
  { path: "test/sync/queue_store_test.dart", origPath: null, kind: "modified", conflict: null },
];

export const demoTracked = [
  "lib/main.dart", "lib/sync/queue_store.dart", "lib/sync/retry_policy.dart", "lib/sync/sync_service.dart", "lib/sync/backoff.dart",
  "lib/screens/settings/notification_settings.dart", "lib/screens/settings/account_settings.dart", "lib/screens/home/home_screen.dart", "test/sync/queue_store_test.dart",
  "pubspec.yaml", "README.md", "android/app/build.gradle", "ios/Runner/Info.plist",
];

export const demoSettings: Settings = { ...DEFAULT_SETTINGS, historyScope: "all", editorCommand: "code" };

export const demoAccounts: Account[] = [{ provider: "github", host: "github.com", username: "minji-park" }];
