// Stashes in the history list. The backend's log leaves them out (git's view of one stash is 2-3 commits); each is
// added back as one row right above the commit it was made on, labeled stash@{n}, and drawn as a gray line off it.
import type { Commit, StashEntry } from "@/lib/types";

export const isStashRow = (commit: Commit): boolean => commit.refs.some((r) => r.kind === "stash");

function stashRow(stash: StashEntry): Commit {
  return {
    oid: stash.oid, parents: stash.parents.slice(0, 1), refs: [{ name: `stash@{${stash.index}}`, kind: "stash" }],
    authorName: stash.authorName, authorEmail: stash.authorEmail, authorTime: stash.createdAt, subject: stash.message,
  };
}

/** Stashes not in the loaded list by their base commit, newest first. */
function stashesByBase(commits: Commit[], stashes: StashEntry[]): Map<string, StashEntry[]> {
  const loaded = new Set(commits.map((c) => c.oid));
  const byBase = new Map<string, StashEntry[]>();
  for (const s of [...stashes].sort((a, b) => a.index - b.index)) {
    const base = s.parents[0];
    if (base === undefined || loaded.has(s.oid)) continue;
    byBase.set(base, [...(byBase.get(base) ?? []), s]);
  }
  return byBase;
}

/**
 * The loaded history with its stashes: each above its base once the base is loaded. A log that reached a stash itself
 * (opened from the sidebar) keeps it in place as a stash row and drops git's index and untracked commits.
 * Built from the loaded pages without changing them, so paging (which counts the backend's rows) is unaffected.
 */
export function withStashRows(commits: Commit[], stashes: StashEntry[]): Commit[] {
  if (stashes.length === 0) return commits;
  const own = new Map(stashes.map((s) => [s.oid, s]));
  const parts = new Set(stashes.flatMap((s) => s.parents.slice(1)));
  const byBase = stashesByBase(commits, stashes);
  const rows: Commit[] = [];
  for (const commit of commits) {
    const stash = own.get(commit.oid);
    if (stash) rows.push(stashRow(stash));
    if (stash || parts.has(commit.oid)) continue;
    for (const s of byBase.get(commit.oid) ?? []) rows.push(stashRow(s));
    rows.push(commit);
  }
  return rows;
}
