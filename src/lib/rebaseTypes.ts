// Values for rewriting history (interactive rebase) and rebasing onto another branch.

export interface PlanCommit {
  oid: string;
  subject: string;
  /** Full message (subject and body). */
  message: string;
  author: string;
}

/** The commits from a chosen one up to HEAD, oldest first. */
export interface RebasePlan {
  /** The commit they are replayed onto; null when the range starts at the first commit. */
  base: string | null;
  commits: PlanCommit[];
  /** Some are already on a remote branch (rewriting them needs a force push). */
  isPushed: boolean;
}

export type RebaseAction = "pick" | "reword" | "squash" | "fixup" | "drop";

export interface RebaseStep {
  oid: string;
  action: RebaseAction;
  /** New message for reword, the combined one for squash. */
  message: string | null;
}

/** done, or stopped at a conflict (the in-progress banner takes over). */
export type RebaseOutcome = "done" | "stopped";
