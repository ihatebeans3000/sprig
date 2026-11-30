// Commands for getting work back and for quitting safely.
import { invoke } from "@tauri-apps/api/core";
import type { Backup, BranchHistory } from "@/lib/recoverTypes";
import { runSafely } from "@/lib/result";

const call = <T>(cmd: string, args: Record<string, unknown> = {}) => runSafely(() => invoke<T>(cmd, args));

export const recoverApi = {
  listBackups: (repo: string) => call<Backup[]>("list_backups", { repo }),
  /** Returns the backup of what was there just before (restoring it undoes this restore). */
  restoreBackup: (repo: string, id: string) => call<Backup>("restore_backup", { repo, id }),
  commitIsPushed: (repo: string, oid: string) => call<boolean>("commit_is_pushed", { repo, oid }),
  /** made: the commit to undo; before: HEAD right before it (null when it was the first commit). */
  undoCommit: (repo: string, made: string, before: string | null) => call<void>("undo_commit", { repo, made, before }),
  branchReflog: (repo: string) => call<BranchHistory>("branch_reflog", { repo }),
  restoreBranch: (repo: string, oid: string) => call<void>("restore_branch", { repo, oid }),
  setUnsaved: (value: boolean) => call<void>("set_unsaved", { value }),
  quitApp: () => call<void>("quit_app"),
};
