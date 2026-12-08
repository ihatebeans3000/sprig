// Types of the Files view: content search, go to definition, blame, and what changes are marked against.
import type { FileChange } from "@/lib/types";

/** One line of a file content search result. line is 1-based. */
export interface GrepHit {
  path: string;
  line: number;
  text: string;
}

/** One go to definition (⌘+click) candidate. line is 1-based. kind: class, function, method, field … */
export interface Definition {
  /** Relative path for repo files, absolute for outside (package, SDK) files. */
  path: string;
  line: number;
  kind: string;
  text: string;
  isExternal: boolean;
  /** Display name: path for repo files, package:flutter/src/… or dart:core/… for outside files. */
  label: string;
}

/** A blame hunk (consecutive lines from the same commit). start is 1-based. */
export interface BlameGroup {
  oid: string;
  author: string;
  authorEmail: string;
  authorTime: number;
  summary: string;
  start: number;
  count: number;
  isUncommitted: boolean;
}

export type FilesCompare = "commit" | "branch";

/** Where the current branch started from a base branch, and the files it has changed since (git/branch_start.rs). */
export interface BranchStart {
  /** As git names it: develop, origin/develop. */
  base: string;
  /** The last commit the branch shares with it. */
  oid: string;
  /** Changed in the working tree since then, committed or not. Untracked files aren't here. */
  files: FileChange[];
}
