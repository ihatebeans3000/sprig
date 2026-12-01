// Types of the Files view: content search, go to definition, blame.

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
