// Splits branch names on "/" into a folder tree. team/fix/a, team/fix/b → team › fix › a, b
import type { Branch } from "@/lib/types";

export interface BranchNode {
  /** Name at this level (folder name or the branch's last segment). */
  label: string;
  /** Unique path used to collapse/expand the folder. */
  key: string;
  branch: Branch | null;
  children: BranchNode[];
}

function insertBranch(root: BranchNode[], branch: Branch, prefix: string) {
  const parts = branch.name.split("/");
  let level = root;
  parts.forEach((part, i) => {
    const key = `${prefix}:${parts.slice(0, i + 1).join("/")}`;
    const isLeaf = i === parts.length - 1;
    let node = level.find((n) => n.label === part && (n.branch === null) !== isLeaf);
    if (!node) {
      node = { label: part, key, branch: isLeaf ? branch : null, children: [] };
      level.push(node);
    }
    level = node.children;
  });
}

/** Folders first, then branches, by name. */
function sortTree(nodes: BranchNode[]): BranchNode[] {
  nodes.sort((a, b) => {
    const aFolder = a.branch === null ? 0 : 1;
    const bFolder = b.branch === null ? 0 : 1;
    return aFolder - bFolder || a.label.localeCompare(b.label);
  });
  nodes.forEach((n) => sortTree(n.children));
  return nodes;
}

export function buildBranchTree(branches: Branch[], prefix: string): BranchNode[] {
  const root: BranchNode[] = [];
  branches.forEach((b) => insertBranch(root, b, prefix));
  return sortTree(root);
}

/** Flattens to only the rows shown on screen, skipping collapsed folders (with depth). */
export function flattenTree(nodes: BranchNode[], collapsed: Set<string>, depth = 0): { node: BranchNode; depth: number }[] {
  return nodes.flatMap((node) => {
    const row = { node, depth };
    if (node.branch || collapsed.has(node.key)) return [row];
    return [row, ...flattenTree(node.children, collapsed, depth + 1)];
  });
}

/** Folders collapsed on first open: local expands only the current branch's path; remote collapses all. */
export function defaultCollapsed(nodes: BranchNode[], expandAll: boolean): Set<string> {
  const keys = new Set<string>();
  const visit = (list: BranchNode[]) =>
    list.forEach((n) => {
      if (n.branch) return;
      if (!expandAll && !containsCurrent(n)) keys.add(n.key);
      visit(n.children);
    });
  visit(nodes);
  return keys;
}

function containsCurrent(node: BranchNode): boolean {
  return node.branch ? node.branch.current : node.children.some(containsCurrent);
}

/** Keys of these folders and every folder under them (for collapse/expand). */
export function folderKeys(nodes: BranchNode[]): string[] {
  return nodes.flatMap((n) => (n.branch ? [] : [n.key, ...folderKeys(n.children)]));
}
