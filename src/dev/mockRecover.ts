// Dev-server stand-ins for backups, undo and the branch reflog. Discards answer with a backup so the Restore button shows.
import type { Backup } from "@/lib/recoverTypes";
import type { Status } from "@/lib/types";

/** For trying the conflict screen: set window.__mockConflict = true in the console (a merge stopped on one file), or
 *  "stash" for a conflict left by a stash pop (no merge in progress). */
export function withMockConflict(st: Status): Status {
  const flag = (window as unknown as { __mockConflict?: boolean | "stash" }).__mockConflict;
  if (!flag) return st;
  return { ...st, operation: flag === "stash" ? null : "merge", conflicted: [{ path: "lib/sync/sync_service.dart", origPath: null, kind: "conflicted", conflict: "both modified" }] };
}

const CONFLICT_PATH = "lib/sync/sync_service.dart";
const CONFLICT_TEXT = [
  "class SyncService {", "  SyncService(this._queue);", "",
  "<<<<<<< HEAD", "  final Duration timeout = const Duration(seconds: 10);", "=======",
  "  final Duration timeout = const Duration(seconds: 30);", "  final int maxRetries = 5;", ">>>>>>> feature/retry-policy", "",
  "  Future<void> run() async {", "    final jobs = await _queue.pending();",
  "<<<<<<< HEAD", "    for (final job in jobs) await _send(job);", "=======", "    for (final job in jobs) await _sendWithRetry(job);", ">>>>>>> feature/retry-policy",
  "  }", "}", "",
].join("\n");

/** read_file for the conflicted demo file while window.__mockConflict is on (else undefined: the normal mock answers). */
export function conflictFileFor(args: Args): unknown {
  if (!(window as unknown as { __mockConflict?: boolean }).__mockConflict || args.path !== CONFLICT_PATH || args.rev) return undefined;
  return { text: CONFLICT_TEXT, reason: null, size: CONFLICT_TEXT.length, hash: "conflict", lineEnding: "lf", bom: false, isEditable: true, linkTarget: null };
}

type Args = Record<string, unknown>;
const now = () => Math.floor(Date.now() / 1000);

function backupOf(paths: string[], reason: string, ago = 0): Backup {
  return { id: `${now() - ago}-000000001`, time: now() - ago, reason, files: paths.map((path) => ({ path, existed: true, skipped: false })) };
}

const pathsOf = (a: Args) => [...((a.tracked as string[]) ?? []), ...((a.untracked as string[]) ?? []), ...(a.path ? [String(a.path)] : [])];

export const recoverHandlers: Record<string, (args: Args) => unknown> = {
  discard: (a) => backupOf(pathsOf(a), "Discard changes"),
  apply_hunk: (a) => (a.action === "discard" ? backupOf(pathsOf(a), "Discard hunk") : null),
  apply_lines: (a) => (a.action === "discard" ? backupOf(pathsOf(a), "Discard lines") : null),
  resolve_conflict: (a) => backupOf(pathsOf(a), "Resolve conflict"),
  list_backups: () => [
    backupOf(["lib/sync/queue_store.dart", "lib/sync/backoff.dart"], "Discard changes", 300),
    backupOf(["lib/main.dart"], "Discard lines", 3600 * 5),
  ],
  restore_backup: () => backupOf(["lib/sync/queue_store.dart"], "Before restoring"),
  // The mock's third_party/sodium has changes inside; the others are clean.
  remove_submodule: (a) => (a.path === "third_party/sodium" ? backupOf(["third_party/sodium/src/crypto.c", "third_party/sodium/NOTES.md"], `Before removing submodule ${String(a.path)}`) : null),
  commit_is_pushed: () => false,
  undo_commit: () => null,
  branch_reflog: () => ({
    branch: "feature/offline-sync",
    entries: [
      { oid: "a".repeat(40), action: "commit: Retry failed uploads with exponential backoff", time: now() - 600 },
      { oid: "b".repeat(40), action: "reset: moving to HEAD~1", time: now() - 3600 },
      { oid: "c".repeat(40), action: "commit (amend): Store sync jobs in SQLite instead of memory", time: now() - 7200 },
    ],
  }),
  restore_branch: () => null,
  resolve_conflict_text: (a) => backupOf(pathsOf(a), "Resolve conflict"),
  restart_conflict: (a) => backupOf(pathsOf(a), "Start conflict over"),
  rebase_plan: () => ({
    base: "0".repeat(40), isPushed: true,
    commits: [
      { oid: "c".repeat(40), subject: "Store sync jobs in SQLite instead of memory", message: "Store sync jobs in SQLite instead of memory", author: "Daniel Cho" },
      { oid: "b".repeat(40), subject: "Fix typo in queue store", message: "Fix typo in queue store", author: "Minji Park" },
      { oid: "a".repeat(40), subject: "Retry failed uploads with exponential backoff", message: "Retry failed uploads with exponential backoff\n\nCaps at five attempts.", author: "Sora Kim" },
    ],
  }),
  rebase_rewrite: () => "done",
  rebase_onto: () => "done",
  set_unsaved: () => null,
  quit_app: () => null,
};
