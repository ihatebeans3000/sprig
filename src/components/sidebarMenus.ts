// Actions when sidebar items (branches, tags, stashes) are clicked or right-clicked.
import { useContextMenu, type MenuEntry } from "@/context/MenuContext";
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { localName, useBranchCommands } from "@/hooks/useBranchCommands";
import { useCommitCommands } from "@/hooks/useCommitCommands";
import { useRemoteCommands } from "@/hooks/useRemoteCommands";
import { useFlowCommands } from "@/hooks/flowFlows";
import { useOpenWebPage } from "@/hooks/useOpenWebPage";
import { flowKindOf, type FlowConfig } from "@/lib/flowTypes";
import { useWorkCommands } from "@/hooks/useWorkCommands";
import { useWorktreeCommands } from "@/hooks/worktreeFlow";
import { appApi } from "@/lib/apiApp";
import type { PushOptions } from "@/lib/apiWrite";
import { branchRequestPage, newRequestPage } from "@/lib/launch";
import { IS_MAC } from "@/lib/shortcuts";
import type { Branch, StashEntry, Tag, Worktree } from "@/lib/types";
import type { RepoData } from "@/context/RepoContext";

type BranchCommands = ReturnType<typeof useBranchCommands>;

interface MenuDeps {
  remotes: ReturnType<typeof useRemoteCommands>;
  flow: ReturnType<typeof useFlowCommands>;
  flowConfig: FlowConfig | null;
  remoteNames: string[];
  cmds: BranchCommands;
  copy: (text: string, what: string) => void;
  show: (rev: string) => void;
  current: string | null;
  /** "Create merge request" / "Create pull request" (or push first) for the branch, when its host has them. */
  request: (b: Branch) => MenuEntry[];
}

/** Goes to this commit in history and selects it (clicking a branch, tag, worktree or stash). Clears any filter and shows all branches. */
export function useShowInHistory() {
  const { setHistoryTarget, setView, historyTarget, requestFocus } = useRepo();
  return (oid: string, label: string) => {
    if (!historyTarget.all || historyTarget.rev || historyTarget.path) setHistoryTarget({ all: true, rev: null, path: null });
    setView("history");
    requestFocus(oid, label);
  };
}

/** Search (↵ on a branch or tag): only commits reachable from it, with its tip selected. */
export function useShowOnly() {
  const { setHistoryTarget, setView, requestFocus } = useRepo();
  return (rev: string, oid: string) => {
    setHistoryTarget({ all: false, rev, path: null });
    setView("history");
    requestFocus(oid, rev);
  };
}

/** Shows only commits reachable from this branch or tag (right-click "Show only …"). */
export function useFilterHistory() {
  const { setHistoryTarget, setView } = useRepo();
  return (rev: string) => {
    setHistoryTarget({ all: false, rev, path: null });
    setView("history");
  };
}

type SendBranch = (branch: string) => Promise<PushOptions | null>;

/**
 * Opens the host's page for a new merge request (GitLab) or pull request (GitHub). A branch not on the server yet gets
 * "Push and create …": the push dialog, then the page for where it was pushed.
 */
function requestItems(b: Branch, data: RepoData, open: (url: string) => void, send: SendBranch): MenuEntry[] {
  const page = branchRequestPage(b, data.branches, data.remotes, data.accounts);
  if (!page) return [];
  if (page.pushed) return [{ label: `Create ${page.kind}`, run: () => open(page.url) }];
  const afterPush = (sent: PushOptions | null) => {
    const remote = sent && data.remotes.find((r) => r.name === sent.remote);
    const next = sent && remote ? newRequestPage(remote, sent.target || sent.branch, data.accounts) : null;
    if (next) open(next.url);
  };
  return [{ label: `Push and create ${page.kind}…`, run: () => void send(b.name).then(afterPush) }];
}

function localOnlyItems(d: MenuDeps, b: Branch): MenuEntry[] {
  return [
    "separator",
    { label: "Push…", run: () => void d.remotes.pushBranch(b.name), disabled: d.remoteNames.length === 0 },
    ...d.request(b),
    ...(d.flowConfig && flowKindOf(d.flowConfig, b.name) ? [{ label: `Finish ${b.name}…`, run: () => void d.flow.finish(b.name) }] : []),
    { label: "Rename…", run: () => void d.cmds.renameBranch(b) },
    { label: "Delete…", run: () => void d.cmds.deleteBranch(b), danger: true, disabled: b.current },
  ];
}

/** Remote branch: delete on the server while the remote exists; once the remote is gone, delete the leftover copy. */
function remoteOnlyItems(d: MenuDeps, b: Branch): MenuEntry[] {
  const remote = b.name.split("/")[0];
  const isAlive = d.remoteNames.includes(remote);
  return [
    "separator",
    ...(isAlive ? d.request(b) : []),
    isAlive
      ? { label: `Delete ${localName(b)} from ${remote}…`, run: () => void d.remotes.deleteOnServer(b.name), danger: true }
      : { label: "Delete leftover copy…", run: () => void d.remotes.deleteLocalCopy(b.name), danger: true },
  ];
}

function branchItems(d: MenuDeps, b: Branch): MenuEntry[] {
  const target = d.current ?? "HEAD";
  return [
    { label: b.remote ? `Check out as ${localName(b)}` : `Check out ${b.name}`, run: () => void d.cmds.checkout(b), disabled: b.current },
    { label: "Show only this branch's history", run: () => d.show(b.name) },
    "separator",
    { label: `Merge ${b.name} into ${target}…`, run: () => void d.cmds.mergeBranch(b, target), disabled: b.current || !d.current },
    { label: `Rebase ${target} onto ${b.name}…`, run: () => void d.cmds.rebaseOnto(b, target), disabled: b.current || !d.current },
    { label: `New branch from ${b.name}…`, run: () => void d.cmds.newBranch(b.name, b.name) },
    { label: "New tag here…", run: () => void d.cmds.createTag(b.oid) },
    ...(b.remote ? remoteOnlyItems(d, b) : localOnlyItems(d, b)),
    "separator",
    { label: "Copy branch name", run: () => d.copy(b.name, "the branch name") },
  ];
}

function useMenuDeps(): MenuDeps {
  const cmds = useBranchCommands();
  const { copyText } = useCommitCommands();
  const show = useFilterHistory();
  const { data } = useRepo();
  const remotes = useRemoteCommands();
  const open = useOpenWebPage();
  return {
    cmds, remotes, remoteNames: data.remotes.map((r) => r.name), flow: useFlowCommands(), flowConfig: data.flow,
    copy: (t, w) => void copyText(t, w), show, current: data.status?.head.branch ?? null,
    request: (b) => requestItems(b, data, open, remotes.sendBranch),
  };
}

/** What can be done with a branch, as its right-click menu in the sidebar has it (also a submenu in the history). */
export function useBranchMenuItems() {
  const deps = useMenuDeps();
  return (branch: Branch) => branchItems(deps, branch);
}

export function useBranchMenu() {
  const { openMenu } = useContextMenu();
  const itemsFor = useBranchMenuItems();
  return (e: React.MouseEvent, branch: Branch) => openMenu(e, itemsFor(branch));
}

export function useTagMenu() {
  const { openMenu } = useContextMenu();
  const d = useMenuDeps();
  return (e: React.MouseEvent, tag: Tag) => openMenu(e, [
    { label: "Show only this tag's history", run: () => d.show(tag.name) },
    { label: `New branch from ${tag.name}…`, run: () => void d.cmds.newBranch(tag.name, tag.name) },
    { label: "Copy tag name", run: () => d.copy(tag.name, "the tag name") },
    ...(d.remoteNames.length ? ["separator" as const] : []),
    ...d.remoteNames.map((remote) => ({ label: `Push to ${remote}…`, run: () => void d.cmds.pushTag(tag.name, remote) })),
    "separator",
    { label: "Delete tag…", run: () => void d.cmds.deleteTag(tag.name), danger: true },
  ]);
}

export function useStashMenu() {
  const { openMenu } = useContextMenu();
  const work = useWorkCommands();
  return (e: React.MouseEvent, entry: StashEntry) => openMenu(e, [
    { label: "Apply", run: () => void work.applyStash(entry, false) },
    { label: "Pop (apply and drop)", run: () => void work.applyStash(entry, true) },
    "separator",
    { label: "Drop…", run: () => void work.dropStash(entry), danger: true },
  ]);
}

/** Worktree right-click: open, Finder, editor, copy path, remove (not the main one, nor the one open here). */
export function useWorktreeMenu() {
  const { openMenu } = useContextMenu();
  const { repo, openRepo, notifyError } = useRepo();
  const { settings } = useSettings();
  const { copyText } = useCommitCommands();
  const worktrees = useWorktreeCommands();
  const editor = settings.editorCommand.trim();
  const report = (p: Promise<{ success: boolean; error?: string }>) => void p.then((r) => !r.success && r.error && notifyError(r.error));
  return (e: React.MouseEvent, w: Worktree) => openMenu(e, [
    { label: "Open in Sprig", run: () => openRepo(w.path), disabled: w.path === repo.root || w.isPrunable },
    { label: IS_MAC ? "Reveal in Finder" : "Show in Explorer", run: () => report(appApi.revealFile(w.path, "")), disabled: w.isPrunable },
    { label: editor ? `Open in ${editor}` : "Open folder", run: () => report(appApi.openFile(w.path, "", editor)), disabled: w.isPrunable },
    "separator",
    { label: "Copy path", run: () => void copyText(w.path, "the path") },
    "separator",
    { label: "Remove worktree…", run: () => void worktrees.remove(w), danger: true, disabled: w.isMain || w.path === repo.root },
  ]);
}

/** Right-click on the HEAD row checked out without a branch: new branch here (to keep new commits), copy hash. */
export function useDetachedMenu() {
  const { openMenu } = useContextMenu();
  const branches = useBranchCommands();
  const { copyText } = useCommitCommands();
  return (e: React.MouseEvent, oid: string) => openMenu(e, [
    { label: "New branch here…", run: () => void branches.newBranch(null, "HEAD") },
    { label: "Copy commit hash", run: () => void copyText(oid, "the commit hash") },
  ]);
}
