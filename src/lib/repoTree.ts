// Files view tree: builds a folder tree from a path list and emits only rows visible under expanded folders (rows render in a virtual list).
// Folders first, then files. By name (case-insensitive).
import type { ChangeKind, FileChange, RepoFile, Status } from "@/lib/types";

export interface TreeDir {
  name: string;
  path: string;
  dirs: Map<string, TreeDir>;
  files: RepoFile[];
}

export type TreeRow =
  | { type: "dir"; path: string; name: string; depth: number; isOpen: boolean }
  | { type: "file"; file: RepoFile; name: string; depth: number };

export function buildTree(files: RepoFile[]): TreeDir {
  const root: TreeDir = { name: "", path: "", dirs: new Map(), files: [] };
  for (const file of files) {
    const parts = file.path.split("/");
    parts.pop();
    let node = root;
    for (const part of parts) {
      let next = node.dirs.get(part);
      if (!next) node.dirs.set(part, (next = { name: part, path: node.path ? `${node.path}/${part}` : part, dirs: new Map(), files: [] }));
      node = next;
    }
    node.files.push(file);
  }
  return root;
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

export function visibleRows(dir: TreeDir, expanded: Set<string>, depth = 0, out: TreeRow[] = []): TreeRow[] {
  for (const sub of [...dir.dirs.values()].sort((a, b) => byName(a.name, b.name))) {
    const isOpen = expanded.has(sub.path);
    out.push({ type: "dir", path: sub.path, name: sub.name, depth, isOpen });
    if (isOpen) visibleRows(sub, expanded, depth + 1, out);
  }
  for (const file of [...dir.files].sort((a, b) => byName(nameOf(a.path), nameOf(b.path)))) {
    out.push({ type: "file", file, name: nameOf(file.path), depth });
  }
  return out;
}

/**
 * Path → change kind (conflicted > unstaged > staged), plus the folders holding changed files. With branchFiles (what
 * the branch changed since it started), those replace the staged and unstaged lists; untracked files and conflicts stay.
 */
export function changeMarks(status: Status | null, branchFiles?: FileChange[]): { files: Map<string, ChangeKind>; dirs: Set<string> } {
  const files = new Map<string, ChangeKind>();
  const untracked = (status?.unstaged ?? []).filter((f) => f.kind === "untracked");
  const lists = branchFiles ? [branchFiles, untracked] : [status?.staged ?? [], status?.unstaged ?? []];
  for (const list of [...lists, status?.conflicted ?? []]) {
    for (const f of list) files.set(f.path, f.kind);
  }
  const dirs = new Set<string>();
  for (const path of files.keys()) {
    const parts = path.split("/").slice(0, -1);
    parts.forEach((_, i) => dirs.add(parts.slice(0, i + 1).join("/")));
  }
  return { files, dirs };
}
