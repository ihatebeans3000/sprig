// Flattens the changed-file list into folder tree rows. A folder holding just one folder and no files is merged, like a/b/c.
import type { FileChange } from "@/lib/types";

export type FileRowData =
  | { type: "dir"; path: string; name: string; depth: number; files: FileChange[] }
  | { type: "file"; file: FileChange; depth: number };

interface DirNode {
  name: string;
  path: string;
  dirs: Map<string, DirNode>;
  files: FileChange[];
}

function insertFile(root: DirNode, file: FileChange) {
  const parts = file.path.split("/");
  parts.pop();
  let node = root;
  for (const part of parts) {
    let next = node.dirs.get(part);
    if (!next) {
      next = { name: part, path: node.path ? `${node.path}/${part}` : part, dirs: new Map(), files: [] };
      node.dirs.set(part, next);
    }
    node = next;
  }
  node.files.push(file);
}

function compactDir(node: DirNode): DirNode {
  let cur = node;
  while (cur.files.length === 0 && cur.dirs.size === 1) {
    const only = [...cur.dirs.values()][0];
    cur = { ...only, name: `${cur.name}/${only.name}` };
  }
  return cur;
}

function filesUnder(node: DirNode): FileChange[] {
  return [...node.files, ...[...node.dirs.values()].flatMap(filesUnder)];
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });

function flattenDir(node: DirNode, depth: number, collapsed: Set<string>): FileRowData[] {
  const dirs = [...node.dirs.values()].map(compactDir).sort((a, b) => byName(a.name, b.name));
  const files = [...node.files].sort((a, b) => byName(a.path, b.path));
  return [
    ...dirs.flatMap((d): FileRowData[] => [
      { type: "dir", path: d.path, name: d.name, depth, files: filesUnder(d) },
      ...(collapsed.has(d.path) ? [] : flattenDir(d, depth + 1, collapsed)),
    ]),
    ...files.map((file): FileRowData => ({ type: "file", file, depth })),
  ];
}

export function buildFileRows(files: FileChange[], asTree: boolean, collapsed: Set<string>): FileRowData[] {
  if (!asTree) return files.map((file) => ({ type: "file", file, depth: 0 }));
  const root: DirNode = { name: "", path: "", dirs: new Map(), files: [] };
  files.forEach((f) => insertFile(root, f));
  return flattenDir(root, 0, collapsed);
}
