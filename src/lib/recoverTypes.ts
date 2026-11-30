// Values for getting work back: backups of discarded files and the current branch's reflog.

export interface BackupFile {
  path: string;
  /** false: the file didn't exist then, so restoring removes it. */
  existed: boolean;
  /** true: not kept (too large, a folder or a link). */
  skipped: boolean;
}

export interface Backup {
  id: string;
  /** Seconds since 1970. */
  time: number;
  /** What was about to happen, e.g. "Discard changes". */
  reason: string;
  files: BackupFile[];
}

export interface ReflogEntry {
  oid: string;
  /** e.g. "commit: Fix crash", "reset: moving to HEAD~1". */
  action: string;
  time: number;
}

export interface BranchHistory {
  branch: string;
  entries: ReflogEntry[];
}
