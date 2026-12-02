// Patch files (see git/patch.rs).

/** commits: how many format-patch mails it holds; 0 for a plain diff. */
export interface PatchInfo {
  files: string[];
  commits: number;
}

export interface PatchOutcome {
  /** Files left with conflict markers (three-way only). */
  conflicts: string[];
}

export type PatchMode = "worktree" | "index" | "commits";
