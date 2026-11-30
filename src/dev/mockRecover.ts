// Dev-server stand-ins for backups, undo and the branch reflog. Discards answer with a backup so the Restore button shows.
import type { Backup } from "@/lib/recoverTypes";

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
  set_unsaved: () => null,
  quit_app: () => null,
};
