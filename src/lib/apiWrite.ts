// Calls for commands that modify the repo. Callers show any confirm dialog.
import { invoke } from "@tauri-apps/api/core";
import { runSafely } from "@/lib/result";
import type { FinishOptions, FinishOutcome, FlowConfig, FlowKind } from "@/lib/flowTypes";
import type { PatchMode, PatchOutcome } from "@/lib/patchTypes";
import type { RebaseOutcome, RebasePlan, RebaseStep } from "@/lib/rebaseTypes";
import type { Backup } from "@/lib/recoverTypes";
import type { StashApplied, SwitchOutcome } from "@/lib/switchTypes";
import type { Fetched, MovedTag, TagMove } from "@/lib/tagMoveTypes";
import type { FileContent, HunkAction, Identity } from "@/lib/types";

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
  /** Saves the conflict editor's text (the file's line ending and BOM kept) and stages it. Returns the backup kept just before. */
  resolveConflictText: (repo: string, path: string, text: string, read: FileContent) =>
    call<Backup>("resolve_conflict_text", { repo, path, text, expectedHash: read.hash, lineEnding: read.lineEnding, bom: read.bom }),
  /** Puts git's conflict markers back ("Start over"). Returns the backup kept just before. */
  restartConflict: (repo: string, path: string) => call<Backup>("restart_conflict", { repo, path }),
  /** The commits from `from` up to HEAD, for "Edit history". */
  rebasePlan: (repo: string, from: string) => call<RebasePlan>("rebase_plan", { repo, from }),
  rebaseRewrite: (repo: string, plan: RebasePlan, steps: RebaseStep[]) => call<RebaseOutcome>("rebase_rewrite", { repo, plan, steps }),
  rebaseOnto: (repo: string, upstream: string) => call<RebaseOutcome>("rebase_onto", { repo, upstream }),
  abortOperation: (repo: string) => call<void>("abort_operation", { repo }),
  continueOperation: (repo: string) => call<void>("continue_operation", { repo }),
  /** Tags a server made again on another commit don't fail it: they come back in movedTags. */
  fetchRemotes: (repo: string) => call<Fetched>("fetch", { repo }),
  /** Where yours and the server's copy of each moved tag point (asks the servers). */
  describeMovedTags: (repo: string, moved: MovedTag[]) => call<TagMove[]>("describe_moved_tags", { repo, moved }),
  replaceMovedTags: (repo: string, moved: MovedTag[]) => call<void>("replace_moved_tags", { repo, moved }),
  pullBranch: (repo: string, rebase: boolean) => call<string>("pull", { repo, rebase }),
  pushBranch: (repo: string, forceWithLease: boolean) => call<string>("push", { repo, forceWithLease }),
  pushWithOptions: (repo: string, options: PushOptions) => call<string>("push_branch", { repo, options }),
  pullFrom: (repo: string, remote: string, branch: string, rebase: boolean, autostash: boolean) =>
    call<string>("pull_from", { repo, remote, branch, rebase, autostash }),
  /** blocked: uncommitted changes are in the way (nothing switched). */
  checkoutBranch: (repo: string, name: string, remote: boolean) => call<SwitchOutcome>("checkout_branch", { repo, name, remote }),
  checkoutCommit: (repo: string, oid: string) => call<SwitchOutcome>("checkout_commit", { repo, oid }),
  /** Keeps a backup of the uncommitted changes, discards them and switches. files: new files git said are in the way. */
  discardAndSwitch: (repo: string, name: string, remote: boolean, detach: boolean, files: string[]) =>
    call<Backup>("discard_and_switch", { repo, name, remote, detach, files }),
  /** Stashes the uncommitted changes, then switches (to a commit with detach). Returns the stash's oid. */
  stashAndSwitch: (repo: string, name: string, remote: boolean, detach: boolean, includeUntracked: boolean, message: string) =>
    call<string>("stash_and_switch", { repo, name, remote, detach, includeUntracked, message }),
  createBranch: (repo: string, name: string, start: string | null, checkout: boolean) =>
    call<void>("create_branch", { repo, name, start, checkout }),
  deleteBranch: (repo: string, name: string, force: boolean) => call<void>("delete_branch", { repo, name, force }),
  /** force: also when the folder has changes that aren't committed. A worktree whose folder is gone is pruned. */
  removeWorktree: (repo: string, path: string, force: boolean) => call<void>("remove_worktree", { repo, path, force }),
  renameBranch: (repo: string, from: string, to: string) => call<void>("rename_branch", { repo, from, to }),
  mergeBranch: (repo: string, name: string, mode: MergeMode = "default") => call<void>("merge_branch", { repo, name, mode }),
  createTag: (repo: string, name: string, oid: string, message: string | null) => call<void>("create_tag", { repo, name, oid, message }),
  deleteTag: (repo: string, name: string) => call<void>("delete_tag", { repo, name }),
  /** paths: only these files (null = all changes). */
  saveStash: (repo: string, message: string, includeUntracked: boolean, paths: string[] | null = null) =>
    call<void>("stash_save", { repo, message, includeUntracked, paths }),
  applyStash: (repo: string, oid: string, pop: boolean) => call<StashApplied>("stash_apply", { repo, oid, pop }),
  dropStash: (repo: string, oid: string) => call<void>("stash_drop", { repo, oid }),
  addRemote: (repo: string, name: string, url: string) => call<void>("add_remote", { repo, name, url }),
  editRemote: (repo: string, name: string, newName: string, url: string) => call<void>("edit_remote", { repo, name, newName, url }),
  removeRemote: (repo: string, name: string) => call<void>("remove_remote", { repo, name }),
  deleteRemoteTracking: (repo: string, name: string) => call<void>("delete_remote_tracking", { repo, name }),
  deleteAllRemoteTracking: (repo: string, remote: string) => call<number>("delete_all_remote_tracking", { repo, remote }),
  deleteRemoteBranch: (repo: string, remote: string, branch: string) => call<string>("delete_remote_branch", { repo, remote, branch }),
  /** staged: the staged change, else the working tree's. Uses the diff tool set in git (diff.guitool / diff.tool). */
  openDifftool: (repo: string, path: string, staged: boolean) => call<void>("open_difftool", { repo, path, staged }),
  flowInit: (repo: string, config: FlowConfig) => call<void>("flow_init", { repo, config }),
  /** Returns the new branch's name. */
  flowStart: (repo: string, kind: FlowKind, name: string, startAt: string | null) => call<string>("flow_start", { repo, kind, name, startAt }),
  flowFinish: (repo: string, branch: string, options: FinishOptions) => call<FinishOutcome>("flow_finish", { repo, branch, options }),
  /** mode: worktree (files only), index (and staged), commits (git am). */
  applyPatch: (repo: string, file: string, mode: PatchMode, threeWay: boolean) => call<PatchOutcome>("apply_patch", { repo, file, mode, threeWay }),
  /** path null: every submodule. Clones what's missing and checks out the recorded commits. */
  updateSubmodules: (repo: string, path: string | null) => call<void>("update_submodules", { repo, path }),
  addSubmodule: (repo: string, url: string, path: string) => call<void>("add_submodule", { repo, url, path }),
  /** The backup of the uncommitted files that were inside, or null when there were none. */
  removeSubmodule: (repo: string, path: string) => call<Backup | null>("remove_submodule", { repo, path }),
  pushTag: (repo: string, remote: string, name: string) => call<string>("push_tag", { repo, remote, name }),
  deleteRemoteTag: (repo: string, remote: string, name: string) => call<string>("delete_remote_tag", { repo, remote, name }),
  pruneRemote: (repo: string, remote: string) => call<string>("prune_remote", { repo, remote }),
  cherryPickMany: (repo: string, oids: string[], options?: ApplyOptions) => call<void>("cherry_pick_many", { repo, oids, options }),
  revertMany: (repo: string, oids: string[], noCommit = false) => call<void>("revert_many", { repo, oids, noCommit }),
  cherryPick: (repo: string, oid: string, options?: ApplyOptions) => call<void>("cherry_pick", { repo, oid, options }),
  revertCommit: (repo: string, oid: string, isMerge: boolean, noCommit = false) => call<void>("revert_commit", { repo, oid, isMerge, noCommit }),
  resetTo: (repo: string, oid: string, mode: "soft" | "mixed" | "hard") => call<void>("reset_to", { repo, oid, mode }),
  setIdentity: (repo: string | null, scope: "global" | "local", identity: Identity) =>
    call<void>("set_identity", { repo, scope, identity }),
};

/** One picked diff line as shown. kind, text and header let the backend refuse a diff that changed since. */
/** recordOrigin: -x (cherry-pick). noCommit: changes left staged. firstParent: merge commits relative to their first parent (-m 1). */
export interface ApplyOptions {
  recordOrigin: boolean;
  noCommit: boolean;
  firstParent: boolean;
}

/** default: fast-forward when possible. squash: changes staged, nothing committed. no-commit: stops before the merge commit. */
export type MergeMode = "default" | "no-ff" | "ff-only" | "squash" | "no-commit";

/** The push dialog's choices (see remote::PushOptions). target empty: the same name as branch. */
export interface PushOptions {
  branch: string;
  remote: string;
  target: string;
  force: boolean;
  tags: boolean;
  track: boolean;
}

export interface LinePick {
  hunk: number;
  /** Index within the hunk's lines. */
  line: number;
  kind: "add" | "del";
  text: string;
  header: string;
}
