// Commit right-click menu. Shared by the list and search.
import { useContextMenu, type MenuEntry } from "@/context/MenuContext";
import { useFiles } from "@/context/FilesContext";
import { useRepo } from "@/context/RepoContext";
import { useScreenDialogs } from "@/context/ScreenDialogs";
import { useBranchCommands } from "@/hooks/useBranchCommands";
import { useCommitCommands } from "@/hooks/useCommitCommands";
import { useCommitFlowMenu } from "@/components/flowMenu";
import { useBranchMenuItems } from "@/components/sidebarMenus";
import { shortenOid } from "@/lib/format";
import type { Branch, Commit, RefKind } from "@/lib/types";

type CommitCommands = ReturnType<typeof useCommitCommands>;
type BranchCommands = ReturnType<typeof useBranchCommands>;

function refItems(commits: CommitCommands, branches: BranchCommands, commit: Commit): MenuEntry[] {
  return [
    { label: "Copy commit hash", run: () => void commits.copyText(commit.oid, "the commit hash") },
    { label: "Copy message", run: () => void commits.copyText(commit.subject, "the message") },
    "separator",
    { label: "New branch here…", run: () => void branches.newBranch(commit.oid, shortenOid(commit.oid)) },
    { label: "New tag here…", run: () => void branches.createTag(commit.oid) },
    { label: "Check out this commit…", run: () => void commits.checkoutCommit(commit) },
  ];
}

const BRANCH_KINDS = new Set<RefKind>(["head", "branch", "remote"]);

/** The branches at the commit, each a submenu with what can be done with it (the same as in the sidebar). */
function branchSubmenus(commit: Commit, branches: Branch[], itemsFor: (b: Branch) => MenuEntry[]): MenuEntry[] {
  const here = commit.refs.filter((r) => BRANCH_KINDS.has(r.kind)).map((r) => branches.find((b) => b.name === r.name));
  const found = here.filter((b): b is Branch => b !== undefined);
  return found.length ? [...found.map((b) => ({ label: b.name, items: itemsFor(b) })), "separator"] : [];
}

/** Opens the Files view at a commit. */
function useBrowseAt() {
  const files = useFiles();
  const { setView } = useRepo();
  return (commit: Commit) => void files.browseAt(commit.oid).then((ok) => ok && setView("files"));
}

/** The commit's menu; loaded is the history shown, to tell which Git Flow branches the commit is on. */
export function useCommitMenuItems() {
  const commits = useCommitCommands();
  const branches = useBranchCommands();
  const { data } = useRepo();
  const rebase = useScreenDialogs();
  const branch = data.status?.head.branch ?? "HEAD";
  const browse = useBrowseAt();
  const branchItemsFor = useBranchMenuItems();
  const flowMenu = useCommitFlowMenu();
  return (commit: Commit, loaded: Commit[] = []): MenuEntry[] => [
    ...branchSubmenus(commit, data.branches, branchItemsFor),
    ...refItems(commits, branches, commit),
    { label: "Browse files at this commit", run: () => browse(commit) },
    ...applyItems(commits, branch, commit),
    flowMenu(commit, loaded),
    "separator",
    { label: "Edit history from here…", run: () => rebase.openRebase(commit.oid), disabled: !data.status?.head.branch },
    ...resetItems(commits, branch, commit),
  ];
}

function applyItems(commits: CommitCommands, branch: string, commit: Commit): MenuEntry[] {
  return [
    "separator",
    { label: `Cherry-pick onto ${branch}`, run: () => void commits.cherryPick(commit) },
    { label: "Revert commit…", run: () => void commits.revert(commit) },
  ];
}

/** One "Reset … here" submenu: soft keeps the changes staged, mixed keeps them unstaged, hard drops them. */
function resetItems(commits: CommitCommands, branch: string, commit: Commit): MenuEntry[] {
  return [{ label: `Reset ${branch} here`, items: [
    { label: "Soft (keep changes staged)…", run: () => void commits.reset(commit, "soft") },
    { label: "Mixed (keep changes unstaged)…", run: () => void commits.reset(commit, "mixed") },
    { label: "Hard (discard changes)…", run: () => void commits.reset(commit, "hard"), danger: true },
  ] }];
}

export function useCommitMenu() {
  const { openMenu } = useContextMenu();
  const itemsFor = useCommitMenuItems();
  return (event: React.MouseEvent, commit: Commit, loaded: Commit[] = []) => openMenu(event, itemsFor(commit, loaded));
}

/** Right-click menu with several commits selected. */
export function useMultiCommitMenu() {
  const { openMenu } = useContextMenu();
  const commits = useCommitCommands();
  const { data } = useRepo();
  const branch = data.status?.head.branch ?? "HEAD";
  return (event: React.MouseEvent, picked: Commit[]) => openMenu(event, [
    { label: `Cherry-pick ${picked.length} commits onto ${branch}`, run: () => void commits.cherryPickMany(picked) },
    { label: `Revert ${picked.length} commits…`, run: () => void commits.revertMany(picked) },
    "separator",
    { label: `Copy ${picked.length} commit hashes`, run: () => void commits.copyText(picked.map((c) => c.oid).join("\n"), "the commit hashes") },
    { label: "Copy subjects", run: () => void commits.copyText(picked.map((c) => `${c.oid.slice(0, 8)} ${c.subject}`).join("\n"), "the subjects") },
  ]);
}
