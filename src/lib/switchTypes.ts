// Results of switching branches and of applying a stash (src-tauri/src/git/switch.rs, stash.rs).

/** git refused to switch because uncommitted changes would be overwritten. */
export interface Blocked {
  files: string[];
  /** New (untracked) files are in the way, so a stash has to include new files. */
  untracked: boolean;
}

export interface SwitchOutcome {
  blocked: Blocked | null;
}

export interface StashApplied {
  /** Files left with conflicts; empty when it applied cleanly. git keeps the stash when there are any. */
  conflicts: string[];
}
