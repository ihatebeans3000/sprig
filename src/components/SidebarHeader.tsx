// Sidebar repository row: repository name. Click opens a list to switch to recent repositories or worktrees; right-click opens the repository menu. × shows only on hover.
import { Icon } from "@/components/Icon";
import { useRepoItems } from "@/components/sidebarSectionMenus";
import { SprigMark } from "@/components/SprigMark";
import { useContextMenu, type MenuEntry } from "@/context/MenuContext";
import { useRepo } from "@/context/RepoContext";
import { api } from "@/lib/api";
import { shortParent, splitPath } from "@/lib/format";
import { keyLabel } from "@/lib/shortcuts";
import type { Worktree } from "@/lib/types";

export interface RepoSwitchProps {
  onOpenRepo: (path: string) => void;
  onPickRepo: () => void;
  onClose: () => void;
}

function repoEntry(path: string, current: string, hint: string, props: RepoSwitchProps): MenuEntry {
  const name = splitPath(path).name;
  return { label: path === current ? `${name}  ✓` : name, hint, disabled: path === current, run: () => props.onOpenRepo(path) };
}

/** Recent repositories, then this repository's other worktrees, then open/close. */
async function switchItems(current: string, worktrees: Worktree[], props: RepoSwitchProps): Promise<MenuEntry[]> {
  const res = await api.fetchRecentRepos();
  const repos = res.success ? res.data : [];
  const gone = await api.missingRepos(repos);
  const isGone = (p: string) => gone.success && gone.data.includes(p);
  const others = worktrees.filter((w) => !repos.includes(w.path));
  return [
    ...repos.map((path) => repoEntry(path, current, isGone(path) ? "missing" : shortParent(path), props)),
    ...(repos.length ? ["separator" as const] : []),
    ...others.map((w) => repoEntry(w.path, current, `worktree · ${w.branch ?? "detached"}`, props)),
    ...(others.length ? ["separator" as const] : []),
    { label: "Open repository…", run: props.onPickRepo, hint: keyLabel("open_repo") },
    { label: "Close tab", run: props.onClose, hint: keyLabel("close_repo") },
  ];
}

export function SidebarHeader(props: RepoSwitchProps) {
  const { repo, data } = useRepo();
  const { openMenu, openMenuAt } = useContextMenu();
  const repoItems = useRepoItems(props.onPickRepo, props.onClose);
  const openSwitcher = async (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    openMenuAt(r.left, r.bottom + 4, await switchItems(repo.root, data.worktrees, props));
  };
  return (
    <div className="sidebar__repo" onContextMenu={(e) => openMenu(e, repoItems())}>
      <button className="repo-switch" title={`${repo.root}\nClick to switch repository`} onClick={(e) => void openSwitcher(e)}>
        <SprigMark size={18} />
        <span className="sidebar__repo-name">{repo.name}</span>
        <Icon name="chevron" size={12} />
      </button>
      <span className="sidebar__repo-gap" />
      <button className="icon-btn sidebar__repo-close" onClick={props.onClose} title="Close tab" aria-label="Close tab"><Icon name="close" size={14} /></button>
    </div>
  );
}
