// Right-click menus for the sidebar's repository header row, section headers, folders and empty space.
import type { MenuEntry } from "@/context/MenuContext";
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { useBranchCommands } from "@/hooks/useBranchCommands";
import { useHiddenRefs } from "@/hooks/useHiddenRefs";
import { useSubmoduleCommands } from "@/hooks/submoduleFlows";
import { useFlowMenuItems } from "@/components/flowMenu";
import { useCommitCommands } from "@/hooks/useCommitCommands";
import { useRemoteCommands } from "@/hooks/useRemoteCommands";
import { useWorkCommands } from "@/hooks/useWorkCommands";
import { appApi } from "@/lib/apiApp";
import { useRunCommand } from "@/context/ShortcutContext";
import { IS_MAC, keyLabel } from "@/lib/shortcuts";

export type TreeAction = "expand" | "collapse";
export type SectionId = "branches" | "worktrees" | "remotes" | "tags" | "stashes" | "submodules";

/** Actions shared by the section header, empty-space and folder menus. */
export function useSidebarActions() {
  const repo = useRepo();
  const branches = useBranchCommands();
  const remote = useRemoteCommands();
  const work = useWorkCommands();
  const hidden = useHiddenRefs();
  const head = repo.data.status?.head, canBranch = !!head && !head.unborn && !repo.busy;
  return {
    newBranch: { label: "New branch…", run: () => void branches.newBranch(null, head?.branch ?? "HEAD"), disabled: !canBranch, hint: keyLabel("new_branch") },
    newTag: { label: "New tag on current commit…", run: () => head?.oid && void branches.createTag(head.oid), disabled: !canBranch },
    fetch: { label: "Fetch all remotes", run: () => void remote.fetchAll(), disabled: !!repo.busy || repo.data.remotes.length === 0, hint: keyLabel("fetch") },
    stash: { label: "Stash changes…", run: () => void work.saveStash(), disabled: !canBranch, hint: keyLabel("stash") },
    refresh: { label: "Refresh", run: () => void repo.reloadAll(true), hint: keyLabel("refresh") },
    addRemote: { label: "Add remote…", run: () => void remote.addRemote(), disabled: !!repo.busy },
    ...useSubmoduleActions(),
    unhide: hidden.list.length ? ["separator" as const, { label: `Show all hidden branches (${hidden.list.length})`, run: hidden.showAll }] : [],
    latestStash: repo.data.stashes[0] ?? null,
    work,
  };
}

/** Submodule and Git Flow entries for the section menus. */
function useSubmoduleActions() {
  const repo = useRepo();
  const submodules = useSubmoduleCommands();
  return {
    flowItems: useFlowMenuItems(),
    addSubmodule: { label: "Add submodule…", run: () => void submodules.add(), disabled: !!repo.busy },
    updateSubmodules: { label: "Update all submodules", run: () => void submodules.updateAll(), disabled: !!repo.busy || repo.data.submodules.length === 0 },
  };
}

type Actions = ReturnType<typeof useSidebarActions>;

function treeItems(onTree: (a: TreeAction) => void): MenuEntry[] {
  return [{ label: "Expand all", run: () => onTree("expand") }, { label: "Collapse all", run: () => onTree("collapse") }];
}

function stashItems(a: Actions): MenuEntry[] {
  const s = a.latestStash;
  return [
    a.stash,
    ...(s ? ["separator" as const, { label: "Apply latest stash", run: () => void a.work.applyStash(s, false) },
      { label: "Pop latest stash", run: () => void a.work.applyStash(s, true) }] : []),
  ];
}

export function sectionItems(id: SectionId, a: Actions, onTree: (a: TreeAction) => void): MenuEntry[] {
  if (id === "branches") return [a.newBranch, "separator", ...a.flowItems, "separator", ...treeItems(onTree), ...a.unhide];
  if (id === "remotes") return [a.fetch, a.addRemote, "separator", ...treeItems(onTree), ...a.unhide];
  if (id === "tags") return [a.newTag];
  if (id === "worktrees") return [a.refresh];
  if (id === "submodules") return [a.updateSubmodules, a.addSubmodule];
  return stashItems(a);
}

/** Sidebar empty space: frequently used actions. */
export function blankItems(a: Actions): MenuEntry[] {
  return [a.newBranch, a.stash, a.fetch, a.addSubmodule, "separator", a.refresh];
}

/** Repository header row right-click: open folder, copy path, other repositories. */
export function useRepoItems(onPick: () => void, onClose: () => void) {
  const { repo, notifyError } = useRepo();
  const run = useRunCommand();
  const { settings } = useSettings();
  const { copyText } = useCommitCommands();
  const editor = settings.editorCommand.trim();
  const report = (p: Promise<{ success: boolean; error?: string }>) =>
    void p.then((r) => !r.success && r.error && notifyError(r.error));
  return (): MenuEntry[] => [
    { label: IS_MAC ? "Reveal in Finder" : "Show in Explorer", run: () => report(appApi.revealFile(repo.root, "")) },
    { label: editor ? `Open in ${editor}` : "Open folder", run: () => report(appApi.openFile(repo.root, "", editor)) },
    { label: "Copy path", run: () => void copyText(repo.root, "the path") },
    "separator",
    { label: "Open repository…", run: onPick, hint: keyLabel("open_repo") },
    { label: "Close tab", run: onClose, hint: keyLabel("close_repo") },
    { label: "Remove from Sprig…", run: () => run("remove_repo") },
  ];
}
