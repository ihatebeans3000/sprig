// Sidebar tag, stash and worktree lists, plus the HEAD row when checked out without a branch.
import { indentOf } from "@/components/BranchTree";
import { Icon } from "@/components/Icon";
import { useDetachedMenu, useShowInHistory, useStashMenu, useTagMenu, useWorktreeMenu } from "@/components/sidebarMenus";
import { useRepo } from "@/context/RepoContext";
import { useWorkCommands } from "@/hooks/useWorkCommands";
import { formatRelativeTime, shortenOid, splitPath } from "@/lib/format";
import type { StashEntry, Tag, Worktree } from "@/lib/types";

export function TagList({ tags, filter }: { tags: Tag[]; filter: string }) {
  const show = useShowInHistory();
  const openMenu = useTagMenu();
  const { focus, view } = useRepo();
  const q = filter.trim().toLowerCase();
  const shown = q ? tags.filter((t) => t.name.toLowerCase().includes(q)) : tags;
  if (shown.length === 0) return <div className="side-empty">{tags.length ? "No matching tags" : "No tags"}</div>;
  return (
    <>
      {shown.map((t) => (
        <div key={t.name} className={view === "history" && focus?.label === t.name ? "side-row side-row--shown" : "side-row"}
          style={{ paddingLeft: indentOf(0) + 16 }} onClick={() => show(t.oid, t.name)} onContextMenu={(e) => openMenu(e, t)}>
          <Icon name="tag" size={14} />
          <span className="side-row__name">{t.name}</span>
        </div>
      ))}
    </>
  );
}

export function StashList({ stashes }: { stashes: StashEntry[] }) {
  const show = useShowInHistory();
  const openMenu = useStashMenu();
  const { applyStash } = useWorkCommands();
  if (stashes.length === 0) return <div className="side-empty">No stashes</div>;
  return (
    <>
      {stashes.map((s) => (
        <div key={s.oid} className="side-row" style={{ paddingLeft: indentOf(0) + 16 }} title={`${s.message}\nDouble-click to apply`}
          onClick={() => show(s.oid, s.message)} onDoubleClick={() => void applyStash(s, false)} onContextMenu={(e) => openMenu(e, s)}>
          <Icon name="stash" size={14} />
          <span className="side-row__name">{s.message}</span>
          <span className="side-row__meta">{formatRelativeTime(s.createdAt)}</span>
        </div>
      ))}
    </>
  );
}

/** Worktrees shown in the sidebar: the main working tree is left out while you're in it, and shown only as a way back from another worktree. */
export function useListedWorktrees() {
  const { repo, data } = useRepo();
  return data.worktrees.filter((w) => !(w.isMain && w.path === repo.root));
}

/** Worktrees: click opens that worktree (the open one is only marked). Right-click: Finder, editor, path. */
export function WorktreeList() {
  const listed = useListedWorktrees();
  if (listed.length === 0) return <div className="side-empty">No linked worktrees</div>;
  return <>{listed.map((w) => <WorktreeRow key={w.path} worktree={w} />)}</>;
}

/** Click goes to that worktree's commit in history; double-click opens the worktree. */
function WorktreeRow({ worktree: w }: { worktree: Worktree }) {
  const { repo, openRepo, focus, view } = useRepo();
  const show = useShowInHistory();
  const openMenu = useWorktreeMenu();
  const isHere = w.path === repo.root;
  const label = `wt:${w.path}`;
  const cls = ["side-row", isHere && "side-row--current", view === "history" && focus?.label === label && "side-row--shown"].filter(Boolean).join(" ");
  return (
    <div className={cls} style={{ paddingLeft: indentOf(0) + 16 }} title={`${w.path}${isHere ? "" : "\nDouble-click to open this worktree"}`}
      onClick={() => w.head && show(w.head, label)} onDoubleClick={() => !isHere && openRepo(w.path)} onContextMenu={(e) => openMenu(e, w)}>
      <Icon name="worktree" size={14} />
      <span className="side-row__name">{splitPath(w.path).name}</span>
      <span className="side-row__meta">{w.isPrunable ? "missing" : w.isMain ? "main working tree" : w.branch ?? "detached"}</span>
    </div>
  );
}

/** Checked out on a commit, not a branch (detached HEAD): shown with a check at the top of the branch list. Click goes to that commit in history; right-click offers create branch here and copy hash. */
export function DetachedHeadRow() {
  const { data, focus, view } = useRepo();
  const show = useShowInHistory();
  const openMenu = useDetachedMenu();
  const head = data.status?.head;
  if (!head?.detached || !head.oid) return null;
  const oid = head.oid;
  const isShown = view === "history" && focus?.label === "HEAD";
  return (
    <div className={isShown ? "side-row side-row--current side-row--detached side-row--shown" : "side-row side-row--current side-row--detached"}
      style={{ paddingLeft: indentOf(0) + 16 }} role="treeitem" onClick={() => show(oid, "HEAD")} onContextMenu={(e) => openMenu(e, oid)}
      title={`HEAD is checked out at ${oid}, not on a branch.\nCreate a branch here to keep new commits.`}>
      <Icon name="check" size={14} />
      <span className="side-row__name">HEAD</span>
      <span className="side-row__meta">detached · {shortenOid(oid)}</span>
    </div>
  );
}
