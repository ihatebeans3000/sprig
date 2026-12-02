// Git Flow (see git/flow.rs).

/** Branch rules, kept in the repository's git config (gitflow.*). Prefixes end with "/". */
export interface FlowConfig {
  main: string;
  develop: string;
  feature: string;
  release: string;
  hotfix: string;
  versionTag: string;
}

export type FlowKind = "feature" | "release" | "hotfix";

export interface FinishOptions {
  /** Release and hotfix: the tag's message; empty makes no tag. */
  tagMessage: string;
  deleteBranch: boolean;
  noFf: boolean;
  rebase: boolean;
}

export interface FinishOutcome {
  mergedInto: string[];
  tag: string | null;
  deleted: boolean;
}

/** What a flow branch is, or null for any other branch. */
export function flowKindOf(c: FlowConfig, branch: string): { kind: FlowKind; name: string } | null {
  const kinds: [FlowKind, string][] = [["feature", c.feature], ["release", c.release], ["hotfix", c.hotfix]];
  const hit = kinds.find(([, prefix]) => branch.startsWith(prefix) && branch.length > prefix.length);
  return hit ? { kind: hit[0], name: branch.slice(hit[1].length) } : null;
}
