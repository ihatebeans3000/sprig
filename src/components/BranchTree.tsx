// Branches as a "/" folder tree. Click shows history, double-click checks out, right-click opens the menu.
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { ProviderIcon } from "@/components/ProviderIcon";
import { useBranchMenu, useShowInHistory } from "@/components/sidebarMenus";
import { useSidebarActions, type TreeAction } from "@/components/sidebarSectionMenus";
import { useDialogs } from "@/context/DialogContext";
import { useContextMenu, type MenuEntry } from "@/context/MenuContext";
import { useCommitCommands } from "@/hooks/useCommitCommands";
import { refOfBranch, refOfFolder, useHiddenRefs } from "@/hooks/useHiddenRefs";
import { useRemoteCommands } from "@/hooks/useRemoteCommands";
import { useRepo } from "@/context/RepoContext";
import { localName, useBranchCommands } from "@/hooks/useBranchCommands";
import { buildBranchTree, defaultCollapsed, flattenTree, folderKeys, type BranchNode } from "@/lib/branchTree";
import { splitPath } from "@/lib/format";
import { remoteInfo } from "@/lib/provider";
import type { Branch, Remote } from "@/lib/types";

export const indentOf = (depth: number) => 12 + depth * 14;

/** "Expand all/Collapse all" from the sidebar section menu. Applied once each time seq changes. */
export interface TreeCommand {
  action: TreeAction;
  seq: number;
}

/** Sets the default collapsed state when data first arrives; after that, follows what the user clicks. */
function useCollapsed(nodes: BranchNode[]) {
  const [collapsed, setCollapsed] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (collapsed === null && nodes.length > 0) setCollapsed(defaultCollapsed(nodes, false));
  }, [nodes, collapsed]);
  const update = (change: (next: Set<string>) => void) => setCollapsed((prev) => {
    const next = new Set(prev ?? defaultCollapsed(nodes, false));
    change(next);
    return next;
  });
  const toggle = (key: string) => update((next) => (next.has(key) ? next.delete(key) : next.add(key)));
  /** Expands or collapses these folders and everything under them. */
  const setFolders = (list: BranchNode[], action: TreeAction) =>
    update((next) => folderKeys(list).forEach((k) => (action === "expand" ? next.delete(k) : next.add(k))));
  return { collapsed: collapsed ?? defaultCollapsed(nodes, false), toggle, setFolders };
}

function useTreeCommand(command: TreeCommand | null, apply: (action: TreeAction) => void) {
  const seen = useRef(0);
  useEffect(() => {
    if (!command || command.seq === seen.current) return;
    seen.current = command.seq;
    apply(command.action);
  });
}

interface BranchTreeProps {
  branches: Branch[];
  prefix: string;
  filter: string;
  emptyText: string;
  command: TreeCommand | null;
}

export function BranchTree({ branches, prefix, filter, emptyText, command }: BranchTreeProps) {
  const nodes = useMemo(() => buildBranchTree(branches, prefix), [branches, prefix]);
  const { collapsed, toggle, setFolders } = useCollapsed(nodes);
  const folderMenu = useFolderMenu(prefix === "remote", setFolders);
  useTreeCommand(command, (action) => setFolders(nodes, action));
  if (filter.trim()) return <FilteredBranches branches={branches} filter={filter} />;
  if (branches.length === 0) return <div className="side-empty">{emptyText}</div>;
  return (
    <div role="tree">
      {flattenTree(nodes, collapsed).map(({ node, depth }) => node.branch
        ? <BranchRow key={node.key} branch={node.branch} label={node.label} depth={depth} />
        : <FolderRow key={node.key} node={node} depth={depth} isOpen={!collapsed.has(node.key)} onToggle={() => toggle(node.key)}
            isRemoteRoot={prefix === "remote" && depth === 0} onMenu={(e) => folderMenu(e, node, depth)} />)}
    </div>
  );
}

/** With a filter, lists matching branches by full name instead of the tree. */
function FilteredBranches({ branches, filter }: { branches: Branch[]; filter: string }) {
  const q = filter.trim().toLowerCase();
  const hits = branches.filter((b) => b.name.toLowerCase().includes(q));
  if (hits.length === 0) return <div className="side-empty">No matching branches</div>;
  return <>{hits.map((b) => <BranchRow key={b.name} branch={b} label={b.name} depth={0} />)}</>;
}

type RemoteCmds = ReturnType<typeof useRemoteCommands>;

function leftoverItems(remotes: RemoteCmds, branches: Branch[], name: string): MenuEntry[] {
  const count = branches.filter((b) => b.remote && b.name.startsWith(`${name}/`)).length;
  return [{ label: `Delete leftover branches of ${name} (${count})…`, run: () => void remotes.clearLeftovers(name, count), danger: true }, "separator"];
}

function liveRemoteItems(remotes: RemoteCmds, remote: Remote, copy: (t: string, w: string) => void): MenuEntry[] {
  const name = remote.name;
  return [
    { label: `Prune branches deleted on ${name}`, run: () => void remotes.prune(name) }, "separator",
    { label: `Edit ${name}…`, run: () => void remotes.editRemote(remote) },
    { label: "Copy URL", run: () => copy(remote.url, "the URL") },
    { label: "Add remote…", run: () => void remotes.addRemote() },
    { label: `Remove ${name}…`, run: () => void remotes.removeRemote(name), danger: true },
    "separator",
  ];
}

/** Menu for a remote-name folder (origin etc.): fetch, prune, edit, copy URL, add, delete. A deleted remote gets leftover-copy cleanup. */
function useRemoteItems() {
  const { fetch } = useSidebarActions();
  const { copyText } = useCommitCommands();
  const remotes = useRemoteCommands();
  const { data } = useRepo();
  return (name: string): MenuEntry[] => {
    const remote = data.remotes.find((r) => r.name === name);
    if (!remote) return leftoverItems(remotes, data.branches, name);
    return [fetch, ...liveRemoteItems(remotes, remote, (t, w) => void copyText(t, w))];
  };
}

/** Folder right-click: expand/collapse everything below, copy path. Top remote folders (origin etc.) also get remote management. */
function useFolderMenu(isRemote: boolean, setFolders: (list: BranchNode[], action: TreeAction) => void) {
  const { openMenu } = useContextMenu();
  const remoteItems = useRemoteItems();
  const { copyText } = useCommitCommands();
  return (e: React.MouseEvent, node: BranchNode, depth: number) => {
    const path = node.key.slice(node.key.indexOf(":") + 1);
    openMenu(e, [
      ...(isRemote && depth === 0 ? remoteItems(node.label) : []),
      { label: `Expand all in ${node.label}`, run: () => setFolders([node], "expand") },
      { label: `Collapse all in ${node.label}`, run: () => setFolders([node], "collapse") },
      "separator",
      { label: "Copy folder path", run: () => void copyText(`${path}/`, "the folder path") },
    ]);
  };
}

interface FolderRowProps {
  node: BranchNode;
  depth: number;
  isOpen: boolean;
  /** Top folder of the remote tree (the remote name): shows the hosting logo and URL. */
  isRemoteRoot: boolean;
  onToggle: () => void;
  onMenu: (e: React.MouseEvent) => void;
}

function FolderRow({ node, depth, isOpen, isRemoteRoot, onToggle, onMenu }: FolderRowProps) {
  const { data } = useRepo();
  const remote = isRemoteRoot ? remoteInfo(node.label, data.remotes, data.accounts) : null;
  const isHidden = useHiddenRefs().isHidden(refOfFolder(node.key));
  return (
    <div className={isHidden ? "side-row side-row--folder side-row--hidden" : "side-row side-row--folder"}
      style={{ paddingLeft: indentOf(depth) }} onClick={onToggle} onContextMenu={onMenu}
      role="treeitem" aria-expanded={isOpen} title={remote ? `${node.label} · ${remote.host}` : undefined}>
      <span className={isOpen ? "twist twist--open" : "twist"}><Icon name="chevron" size={12} /></span>
      {isRemoteRoot ? <ProviderIcon provider={remote?.provider ?? "git"} /> : <Icon name="folder" size={14} />}
      <span className="side-row__name">{node.label}</span>
      {isRemoteRoot && <span className="side-row__meta side-row__host">{remote ? remote.host : "removed"}</span>}
      <EyeToggle refName={refOfFolder(node.key)} what={`everything in ${node.label}`} />
    </div>
  );
}

/** Eye shown on hover: click hides from history or shows again. A branch hidden with its folder is shown from the folder. */
function EyeToggle({ refName, what }: { refName: string; what: string }) {
  const { list, isHidden, toggle } = useHiddenRefs();
  const hidden = isHidden(refName);
  const byFolder = hidden && !list.includes(refName);
  const title = byFolder ? "Hidden with its folder. Show the folder to show it." : hidden ? `Show ${what} in history` : `Hide ${what} from history`;
  return (
    <button className={hidden ? "eye eye--on" : "eye"} title={title} aria-label={title} disabled={byFolder}
      onClick={(e) => { e.stopPropagation(); toggle(refName); }} onDoubleClick={(e) => e.stopPropagation()}>
      <Icon name={hidden ? "eyeOff" : "eye"} size={13} />
    </button>
  );
}

/** "ahead 2, behind 1" → "↑2 ↓1" */
function compactTrack(track: string): string {
  return track.replace(/ahead (\d+)/, "↑$1").replace(/behind (\d+)/, "↓$1").replace(",", "");
}

/** Path of the other worktree this branch is checked out in. Double-click opens that worktree instead of checking out. */
function useOtherWorktree(branch: Branch): string | null {
  const { repo, data } = useRepo();
  const name = localName(branch);
  return data.worktrees.find((w) => w.branch === name && w.path !== repo.root)?.path ?? null;
}

function branchTitle(branch: Branch, worktree: string | null): string {
  const base = branch.upstream ? `${branch.name} → ${branch.upstream}` : branch.name;
  return worktree ? `${base}\nChecked out in ${worktree}` : `${base}\nDouble-click to check out`;
}

/** Double-click checks out. git refuses a branch checked out in another worktree, so asks whether to open that worktree. */
function useBranchDoubleClick(branch: Branch, worktree: string | null) {
  const { openRepo, notifyDone } = useRepo();
  const { confirm } = useDialogs();
  const { checkout } = useBranchCommands();
  return async () => {
    if (branch.current) return notifyDone(`Already on ${branch.name}.`);
    if (!worktree) return void checkout(branch);
    const ok = await confirm({
      title: `${branch.name} is checked out in another worktree`,
      message: `Git can't check out the same branch twice.\nOpen ${worktree} instead?`, confirmLabel: "Open worktree",
    });
    if (ok) openRepo(worktree);
  };
}

function BranchRow({ branch, label, depth }: { branch: Branch; label: string; depth: number }) {
  const { focus, view } = useRepo();
  const show = useShowInHistory();
  const openMenu = useBranchMenu();
  const worktree = useOtherWorktree(branch);
  const open = useBranchDoubleClick(branch, worktree);
  const isShown = view === "history" && focus?.label === branch.name;
  const isHidden = useHiddenRefs().isHidden(refOfBranch(branch));
  const cls = ["side-row", branch.current && "side-row--current", isShown && "side-row--shown", isHidden && "side-row--hidden"].filter(Boolean).join(" ");
  return (
    <div className={cls} style={{ paddingLeft: indentOf(depth) + 16 }} role="treeitem" title={branchTitle(branch, worktree)}
      onClick={() => show(branch.oid, branch.name)} onDoubleClick={() => void open()} onContextMenu={(e) => openMenu(e, branch)}>
      <Icon name={branch.current ? "check" : "branch"} size={14} />
      <span className="side-row__name">{label}</span>
      {worktree && !branch.remote && <span className="side-row__stack" title={`Checked out in worktree ${splitPath(worktree).name}\n${worktree}`}><Icon name="worktree" size={13} /></span>}
      {branch.track && <span className="side-row__meta">{compactTrack(branch.track)}</span>}
      {!branch.current && <EyeToggle refName={refOfBranch(branch)} what={branch.name} />}
    </div>
  );
}
