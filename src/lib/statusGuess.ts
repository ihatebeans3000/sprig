// Moves files between the staged and unstaged lists right away, so the list reacts the moment you click.
// The reload that follows the git command replaces this guess with git's real status.
import type { ChangeKind, FileChange, Status } from "@/lib/types";

/** git lists paths in byte order. */
const byPath = (a: FileChange, b: FileChange) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);

const stagedKind = (k: ChangeKind): ChangeKind => (k === "untracked" ? "added" : k);
const unstagedKind = (k: ChangeKind): ChangeKind => (k === "added" ? "untracked" : k);

/** Adds the moved files to a list (a file already there, e.g. partly staged, keeps its entry). */
function mergeInto(list: FileChange[], moved: FileChange[], kindOf: (k: ChangeKind) => ChangeKind): FileChange[] {
  const have = new Set(list.map((f) => f.path));
  const added = moved.filter((f) => !have.has(f.path)).map((f) => ({ ...f, kind: kindOf(f.kind), conflict: null }));
  return [...list, ...added].sort(byPath);
}

export function stageLocally(st: Status, files: FileChange[]): Status {
  const paths = new Set(files.map((f) => f.path));
  const moved = [...st.unstaged, ...st.conflicted].filter((f) => paths.has(f.path));
  return {
    ...st,
    unstaged: st.unstaged.filter((f) => !paths.has(f.path)),
    conflicted: st.conflicted.filter((f) => !paths.has(f.path)),
    staged: mergeInto(st.staged, moved, stagedKind),
  };
}

export function unstageLocally(st: Status, files: FileChange[]): Status {
  const paths = new Set(files.map((f) => f.path));
  const moved = st.staged.filter((f) => paths.has(f.path));
  return { ...st, staged: st.staged.filter((f) => !paths.has(f.path)), unstaged: mergeInto(st.unstaged, moved, unstagedKind) };
}

/** Discarded working-tree changes leave the unstaged list (staged parts stay). */
export function discardLocally(st: Status, files: FileChange[]): Status {
  const paths = new Set(files.map((f) => f.path));
  return { ...st, unstaged: st.unstaged.filter((f) => !paths.has(f.path)) };
}
