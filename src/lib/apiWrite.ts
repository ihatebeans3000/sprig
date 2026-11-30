// Calls for commands that modify the repo. Callers show any confirm dialog.
import { invoke } from "@tauri-apps/api/core";
import { runSafely } from "@/lib/result";
import type { ConflictPart, Resolution } from "@/lib/conflictTypes";
import type { RebaseOutcome, RebasePlan, RebaseStep } from "@/lib/rebaseTypes";
import type { Backup } from "@/lib/recoverTypes";
import type { HunkAction, Identity } from "@/lib/types";

const call = <T>(cmd: string, args: Record<string, unknown>) => runSafely(() => invoke<T>(cmd, args));

export const write = {
  stagePaths: (repo: string, paths: string[]) => call<void>("stage", { repo, paths }),
  unstagePaths: (repo: string, paths: string[]) => call<void>("unstage", { repo, paths }),
  commitChanges: (repo: string, message: string, amend: boolean) => call<string>("commit", { repo, message, amend }),
  /** Returns the backup kept just before (restore it to undo the discard). */
  discardChanges: (repo: string, tracked: string[], untracked: string[]) => call<Backup>("discard", { repo, tracked, untracked }),
  applyHunk: (repo: string, path: string, hunkIndex: number, action: HunkAction, context: number) =>
    call<Backup | null>("apply_hunk", { repo, path, hunkIndex, action, context }),
  /** Stages, unstages or discards only the picked lines of the shown diff. */
  applyLines: (repo: string, path: string, picks: LinePick[], action: HunkAction, context: number) =>
    call<Backup | null>("apply_lines", { repo, path, picks, action, context }),
  resolveConflict: (repo: string, path: string, side: "ours" | "theirs") => call<Backup>("resolve_conflict", { repo, path, side }),
  /** The conflicted file in parts; null when it has no readable markers (then only Ours/Theirs or the editor). */
  readConflict: (repo: string, path: string) => call<ConflictPart[] | null>("read_conflict", { repo, path }),
  /** Writes the file with each conflict resolved and stages it. Returns the backup kept just before. */
  resolveConflictParts: (repo: string, path: string, resolutions: Resolution[]) => call<Backup>("resolve_conflict_parts", { repo, path, resolutions }),
  /** Puts git's conflict markers back ("Start over"). Returns the backup kept just before. */
  restartConflict: (repo: string, path: string) => call<Backup>("restart_conflict", { repo, path }),
  /** The commits from `from` up to HEAD, for "Edit history". */
  rebasePlan: (repo: string, from: string) => call<RebasePlan>("rebase_plan", { repo, from }),
  rebaseRewrite: (repo: string, plan: RebasePlan, steps: RebaseStep[]) => call<RebaseOutcome>("rebase_rewrite", { repo, plan, steps }),
  rebaseOnto: (repo: string, upstream: string) => call<RebaseOutcome>("rebase_onto", { repo, upstream }),
  abortOperation: (repo: string) => call<void>("abort_operation", { repo }),
  continueOperation: (repo: string) => call<void>("continue_operation", { repo }),
  fetchRemotes: (repo: string) => call<string>("fetch", { repo }),
  pullBranch: (repo: string, rebase: boolean) => call<string>("pull", { repo, rebase }),
  pushBranch: (repo: string, forceWithLease: boolean) => call<string>("push", { repo, forceWithLease }),
  checkoutBranch: (repo: string, name: string, remote: boolean) => call<void>("checkout_branch", { repo, name, remote }),
  checkoutCommit: (repo: string, oid: string) => call<void>("checkout_commit", { repo, oid }),
  createBranch: (repo: string, name: string, start: string | null, checkout: boolean) =>
    call<void>("create_branch", { repo, name, start, checkout }),
  deleteBranch: (repo: string, name: string, force: boolean) => call<void>("delete_branch", { repo, name, force }),
  renameBranch: (repo: string, from: string, to: string) => call<void>("rename_branch", { repo, from, to }),
  mergeBranch: (repo: string, name: string) => call<void>("merge_branch", { repo, name }),
  createTag: (repo: string, name: string, oid: string, message: string | null) => call<void>("create_tag", { repo, name, oid, message }),
  deleteTag: (repo: string, name: string) => call<void>("delete_tag", { repo, name }),
  /** paths: only these files (null = all changes). */
  saveStash: (repo: string, message: string, includeUntracked: boolean, paths: string[] | null = null) =>
    call<void>("stash_save", { repo, message, includeUntracked, paths }),
  applyStash: (repo: string, index: number, pop: boolean) => call<void>("stash_apply", { repo, index, pop }),
  dropStash: (repo: string, index: number) => call<void>("stash_drop", { repo, index }),
  addRemote: (repo: string, name: string, url: string) => call<void>("add_remote", { repo, name, url }),
  editRemote: (repo: string, name: string, newName: string, url: string) => call<void>("edit_remote", { repo, name, newName, url }),
  removeRemote: (repo: string, name: string) => call<void>("remove_remote", { repo, name }),
  deleteRemoteTracking: (repo: string, name: string) => call<void>("delete_remote_tracking", { repo, name }),
  deleteAllRemoteTracking: (repo: string, remote: string) => call<number>("delete_all_remote_tracking", { repo, remote }),
  deleteRemoteBranch: (repo: string, remote: string, branch: string) => call<string>("delete_remote_branch", { repo, remote, branch }),
  pruneRemote: (repo: string, remote: string) => call<string>("prune_remote", { repo, remote }),
  cherryPickMany: (repo: string, oids: string[]) => call<void>("cherry_pick_many", { repo, oids }),
  revertMany: (repo: string, oids: string[]) => call<void>("revert_many", { repo, oids }),
  cherryPick: (repo: string, oid: string) => call<void>("cherry_pick", { repo, oid }),
  revertCommit: (repo: string, oid: string, isMerge: boolean) => call<void>("revert_commit", { repo, oid, isMerge }),
  resetTo: (repo: string, oid: string, mode: "soft" | "mixed" | "hard") => call<void>("reset_to", { repo, oid, mode }),
  setIdentity: (repo: string | null, scope: "global" | "local", identity: Identity) =>
    call<void>("set_identity", { repo, scope, identity }),
};

/** One picked diff line as shown. kind, text and header let the backend refuse a diff that changed since. */
export interface LinePick {
  hunk: number;
  /** Index within the hunk's lines. */
  line: number;
  kind: "add" | "del";
  text: string;
  header: string;
}
