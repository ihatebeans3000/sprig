// Read command calls. All return a Result.
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { runSafely, type Result } from "@/lib/result";
import type { BlameGroup, BranchStart, Definition, GrepHit, Branch, Commit, CommitDetails, DiffOptions, DiffSource, FileChange, FileContent, FileDiff, FileStat, HistoryTarget, Identity, Remote, RepoFile, RepoInfo, StashEntry, Status, Submodule, Tag, Worktree } from "@/lib/types";
import type { FlowConfig } from "@/lib/flowTypes";
import type { PatchInfo } from "@/lib/patchTypes";

export const api = {
  openRepo: (path: string) => runSafely(() => invoke<RepoInfo>("open_repo", { path })),
  fetchRecentRepos: () => runSafely(() => invoke<string[]>("recent_repos")),
  forgetRepo: (path: string) => runSafely(() => invoke<string[]>("forget_repo", { path })),
  /** The ones whose folder is gone or isn't a repository anymore. */
  missingRepos: (paths: string[]) => runSafely(() => invoke<string[]>("missing_repos", { paths })),
  fetchStatus: (repo: string) => runSafely(() => invoke<Status>("status", { repo })),
  fetchDiff: (repo: string, path: string, origPath: string | null, source: DiffSource, options: DiffOptions) =>
    runSafely(() => invoke<FileDiff>("diff_file", { repo, path, origPath, source, options })),
  /** topo: each branch's commits kept together (--topo-order); otherwise time order (--date-order). */
  fetchLog: (repo: string, skip: number, limit: number, target: HistoryTarget, hidden: string[] = [], topo = false) =>
    runSafely(() => invoke<Commit[]>("log", { repo, skip, limit, all: target.all, rev: target.rev, path: target.path, hidden, topo })),
  fetchBranches: (repo: string) => runSafely(() => invoke<Branch[]>("branches", { repo })),
  fetchCommitFiles: (repo: string, oid: string) => runSafely(() => invoke<FileChange[]>("commit_files", { repo, oid })),
  fetchCommitDiff: (repo: string, oid: string, file: FileChange, options: DiffOptions) =>
    runSafely(() => invoke<FileDiff>("commit_diff", { repo, oid, path: file.path, origPath: file.origPath, options })),
  fetchCommitDetails: (repo: string, oid: string) => runSafely(() => invoke<CommitDetails>("commit_details", { repo, oid })),
  fetchRangeFiles: (repo: string, from: string, to: string) => runSafely(() => invoke<FileChange[]>("range_files", { repo, from, to })),
  fetchRangeStats: (repo: string, from: string, to: string) => runSafely(() => invoke<FileStat[]>("range_stats", { repo, from, to })),
  fetchRangeDiff: (repo: string, from: string, to: string, file: FileChange, options: DiffOptions) =>
    runSafely(() => invoke<FileDiff>("range_diff", { repo, from, to, path: file.path, origPath: file.origPath, options })),
  fetchCommitMessage: (repo: string, oid: string) => runSafely(() => invoke<string>("commit_message", { repo, oid })),
  /** git's message for the next commit after a squash merge, or a merge, revert or cherry-pick stopped before committing. */
  fetchPreparedMessage: (repo: string) => runSafely(() => invoke<string | null>("prepared_message", { repo })),
  fetchRemotes: (repo: string) => runSafely(() => invoke<Remote[]>("remotes", { repo })),
  fetchTags: (repo: string) => runSafely(() => invoke<Tag[]>("tags", { repo })),
  fetchStashes: (repo: string) => runSafely(() => invoke<StashEntry[]>("stashes", { repo })),
  fetchTrackedFiles: (repo: string) => runSafely(() => invoke<string[]>("tracked_files", { repo })),
  searchCommits: (repo: string, query: string, limit: number) => runSafely(() => invoke<Commit[]>("search_commits", { repo, query, limit })),
  fetchIdentity: (repo: string | null, scope: "global" | "local") =>
    runSafely(() => invoke<Identity>("identity", { repo, scope })),
  fetchCredentialHelper: (repo: string | null) => runSafely(() => invoke<string>("credential_helper", { repo })),
  fetchWorktrees: (repo: string) => runSafely(() => invoke<Worktree[]>("worktrees", { repo })),
  fetchSubmodules: (repo: string) => runSafely(() => invoke<Submodule[]>("submodules", { repo })),
  discoverRepos: () => runSafely(() => invoke<string[]>("discover_repos")),
  pickFolder: () => runSafely(() => open({ directory: true, multiple: false })),
  pickPatchFile: () => runSafely(() => open({ directory: false, multiple: false, title: "Choose a patch file" })),
  fetchFlowConfig: (repo: string) => runSafely(() => invoke<FlowConfig | null>("flow_config", { repo })),
  inspectPatch: (repo: string, file: string) => runSafely(() => invoke<PatchInfo>("inspect_patch", { repo, file })),
  /** Clones into folder name under parent and returns its path. Progress comes as "clone-progress" events. */
  cloneRepo: (url: string, parent: string, name: string, submodules: boolean) =>
    runSafely(() => invoke<string>("clone_repo", { url, parent, name, submodules })),
  cancelClone: () => runSafely(() => invoke<boolean>("cancel_clone")),
  /** rev null: working tree (tracked + new files); otherwise that commit's files. */
  listFiles: (repo: string, rev: string | null) => runSafely(() => invoke<RepoFile[]>("list_files", { repo, rev })),
  readFile: (repo: string, path: string, rev: string | null) => runSafely(() => invoke<FileContent>("read_file", { repo, path, rev })),
  branchStart: (repo: string, base: string | null) => runSafely(() => invoke<BranchStart>("branch_start", { repo, base })),
  /** If the disk changed since opening, fails with an error starting with CHANGED_ON_DISK. */
  saveFile: (repo: string, path: string, text: string, content: FileContent) =>
    runSafely(() => invoke<FileContent>("save_file", { repo, path, text, expectedHash: content.hash, lineEnding: content.lineEnding, bom: content.bom })),
  /** Search file contents (default: literal, case-insensitive). 2+ characters. With path, only within that file. */
  grepFiles: (repo: string, query: string, rev: string | null, options: GrepOptions = {}) =>
    runSafely(() => invoke<GrepHit[]>("grep_files", { repo, query, rev, ...options })),
  /** Definitions of name (definition sites found by tree-sitter, matched by name only). If any are in from (current file), only those. */
  findDefinitions: (repo: string, name: string, rev: string | null, from: string | null) =>
    runSafely(() => invoke<Definition[]>("find_definitions", { repo, name, rev, from })),
  /** A file outside the repo (this project's packages, SDK), read-only. */
  readExternalFile: (repo: string, path: string) => runSafely(() => invoke<{ content: FileContent; label: string }>("read_external_file", { repo, path })),
  /** Prebuilds the package index for go to definition (returns nothing). */
  warmDefinitions: (repo: string) => runSafely(() => invoke<void>("warm_definitions", { repo })),
  blameFile: (repo: string, path: string, rev: string | null) => runSafely(() => invoke<BlameGroup[]>("blame_file", { repo, path, rev })),
};

export interface GrepOptions {
  caseSensitive?: boolean;
  wholeWord?: boolean;
  regex?: boolean;
  path?: string | null;
}

/** Whether it's a file outside the repo (package/SDK file reached via go to definition): an absolute path. */
export const isExternalPath = (path: string) => /^(\/|[A-Za-z]:[\\/])/.test(path);

/** Reads file content. Files outside the repo are read-only (label is the package:… name). */
export async function readAnyFile(repo: string, path: string, rev: string | null): Promise<Result<{ content: FileContent; label: string | null }>> {
  if (!isExternalPath(path)) {
    const res = await api.readFile(repo, path, rev);
    return res.success ? { success: true, data: { content: res.data, label: null } } : res;
  }
  return api.readExternalFile(repo, path);
}

/** Error prefix for a refused save (disk changed since opening). Same as backend workfile.rs. */
export const CHANGED_ON_DISK = "The file changed on disk";

/** A renamed file needs both paths passed together to be reverted as a whole. */
export function listChangePaths(file: FileChange): string[] {
  return file.origPath ? [file.path, file.origPath] : [file.path];
}
