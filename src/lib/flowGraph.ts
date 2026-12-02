// Which Git Flow branches a commit is on, from the loaded history: the branch reaches it and the branch it started
// from (develop, or main for a hotfix) doesn't. Commits the branch shares with develop don't count, or every feature
// would be "on" every old develop commit.
import { flowKindOf, type FlowConfig } from "@/lib/flowTypes";
import type { Branch, Commit } from "@/lib/types";

/** Commits reachable from start through the loaded history (the walk stops where the history isn't loaded). */
function reachableFrom(byOid: Map<string, Commit>, start: string): Set<string> {
  const seen = new Set<string>();
  const stack = [start];
  while (stack.length > 0) {
    const oid = stack.pop() as string;
    if (seen.has(oid)) continue;
    seen.add(oid);
    stack.push(...(byOid.get(oid)?.parents ?? []));
  }
  return seen;
}

export function flowBranchesWith(commits: Commit[], branches: Branch[], flow: FlowConfig, oid: string): string[] {
  const byOid = new Map(commits.map((c) => [c.oid, c]));
  const reach = new Map<string, Set<string>>();
  const reaches = (tip: string) => (reach.get(tip) ?? reach.set(tip, reachableFrom(byOid, tip)).get(tip) as Set<string>).has(oid);
  const local = branches.filter((b) => !b.remote);
  const tipOf = (name: string) => local.find((b) => b.name === name)?.oid;
  return local.filter((b) => {
    const kind = flowKindOf(flow, b.name)?.kind;
    const base = kind && tipOf(kind === "hotfix" ? flow.main : flow.develop);
    return !!kind && reaches(b.oid) && !(base && reaches(base));
  }).map((b) => b.name);
}
