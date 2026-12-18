// Sidebar: top row (traffic lights, collapse button, window drag), repository switcher row, view switcher, then filter + branch tree (local, remote), tags, stashes.
// In the files view that area becomes the file tree.
// Repository row, section headers, folders and empty space all have right-click menus.
import { useState, type ReactNode } from "react";
import { BranchTree, type TreeCommand } from "@/components/BranchTree";
import { FileTree } from "@/components/files/FileTree";
import { Icon } from "@/components/Icon";
import { SidebarHeader, type RepoSwitchProps } from "@/components/SidebarHeader";
import { SidebarNav } from "@/components/SidebarNav";
import { DetachedHeadRow, StashList, TagList, useListedWorktrees, WorktreeList } from "@/components/SidebarLists";
import { SubmoduleList } from "@/components/SubmoduleList";
import { blankItems, sectionItems, useSidebarActions, type SectionId, type TreeAction } from "@/components/sidebarSectionMenus";
import { useContextMenu } from "@/context/MenuContext";
import { useRepo } from "@/context/RepoContext";
import { ColumnGrip, SIDEBAR_COLUMN } from "@/hooks/useColumnResize";
import type { Branch } from "@/lib/types";
import { useSidebarKeys } from "@/hooks/useSidebarKeys";
import { SidebarToggle } from "@/hooks/useSidebarToggle";

export function Sidebar(props: RepoSwitchProps) {
  const { view } = useRepo();
  return (
    <aside className="sidebar">
      <ColumnGrip spec={SIDEBAR_COLUMN} label="Resize sidebar" />
      <div className="sidebar__top" data-tauri-drag-region>
        <SidebarToggle />
        <span className="sidebar__top-gap" data-tauri-drag-region />
      </div>
      <SidebarHeader {...props} />
      <SidebarNav />
      {view === "files" ? <FileTree /> : <RefsPane />}
    </aside>
  );
}

/** Filter + worktrees, branches, remotes, tags, stashes. ↑↓←→ move in the list (useSidebarKeys). */
function RefsPane() {
  const [filter, setFilter] = useState("");
  const keys = useSidebarKeys();
  return (
    <>
      <div className="sidebar__filter">
        <Icon name="search" size={14} />
        <input placeholder="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} onKeyDown={keys.fromFilter}
          aria-label="Filter branches and tags" />
      </div>
      <SidebarSections filter={filter} keys={keys} />
    </>
  );
}

/** Passes "Expand all/Collapse all" from the section header menu to the trees (once each time seq changes). */
function useTreeCommands() {
  const [commands, setCommands] = useState<Record<"local" | "remote", TreeCommand | null>>({ local: null, remote: null });
  const send = (tree: "local" | "remote") => (action: TreeAction) =>
    setCommands((c) => ({ ...c, [tree]: { action, seq: (c[tree]?.seq ?? 0) + 1 } }));
  return { commands, send };
}

/** Openers for the section header menu and the empty-space menu. */
function useSectionMenus() {
  const { openMenu } = useContextMenu();
  const actions = useSidebarActions();
  const { commands, send } = useTreeCommands();
  const menuFor = (id: SectionId, onTree: (a: TreeAction) => void = () => undefined) =>
    (e: React.MouseEvent) => openMenu(e, sectionItems(id, actions, onTree));
  return { commands, send, menuFor, openBlank: (e: React.MouseEvent) => openMenu(e, blankItems(actions)) };
}

function SidebarSections({ filter, keys }: { filter: string; keys: ReturnType<typeof useSidebarKeys> }) {
  const { data } = useRepo();
  const { commands, send, menuFor, openBlank } = useSectionMenus();
  const worktrees = useListedWorktrees();
  const [local, remote] = [data.branches.filter((b) => !b.remote), data.branches.filter((b) => b.remote)];
  return (
    <div className="sidebar__scroll" ref={keys.box} tabIndex={-1} onKeyDown={keys.onKeyDown} onMouseDown={keys.onMouseDown} onContextMenu={openBlank}>
      <Section title="Worktrees" count={worktrees.length} onMenu={menuFor("worktrees")}><WorktreeList /></Section>
      <Section title="Branches" count={local.length} action={<NewBranchButton />} onMenu={menuFor("branches", send("local"))}>
        <LocalBranches branches={local} filter={filter} command={commands.local} />
      </Section>
      <Section title="Remotes" count={remote.length} onMenu={menuFor("remotes", send("remote"))}>
        <BranchTree branches={remote} prefix="remote" filter={filter} emptyText="No remote branches" command={commands.remote} />
      </Section>
      <Section title="Tags" count={data.tags.length} initiallyOpen={false} onMenu={menuFor("tags")}><TagList tags={data.tags} filter={filter} /></Section>
      <Section title="Stashes" count={data.stashes.length} onMenu={menuFor("stashes")}><StashList stashes={data.stashes} /></Section>
      {data.submodules.length > 0 && <SubmoduleSection onMenu={menuFor("submodules")} />}
    </div>
  );
}

/** Shown only when the repository has submodules (adding one is in the menus and the palette). */
function SubmoduleSection({ onMenu }: { onMenu: (e: React.MouseEvent) => void }) {
  const { data } = useRepo();
  return <Section title="Submodules" count={data.submodules.length} onMenu={onMenu}><SubmoduleList submodules={data.submodules} /></Section>;
}

/** Local branches. When checked out without a branch, a HEAD row (check) goes on top. */
function LocalBranches({ branches, filter, command }: { branches: Branch[]; filter: string; command: TreeCommand | null }) {
  return (
    <>
      <DetachedHeadRow />
      <BranchTree branches={branches} prefix="local" filter={filter} emptyText="No branches yet" command={command} />
    </>
  );
}

interface SectionProps {
  title: string;
  count: number;
  action?: ReactNode;
  initiallyOpen?: boolean;
  onMenu: (e: React.MouseEvent) => void;
  children: ReactNode;
}

function Section({ title, count, action, initiallyOpen = true, onMenu, children }: SectionProps) {
  const [isOpen, setOpen] = useState(initiallyOpen);
  return (
    <section className="side-section">
      <div className="side-section__head" onContextMenu={onMenu}>
        <button className="side-section__toggle" onClick={() => setOpen(!isOpen)} aria-expanded={isOpen}>
          <span className={isOpen ? "twist twist--open" : "twist"}><Icon name="chevron" size={12} /></span>
          {title}
          <span className="side-section__count">{count}</span>
        </button>
        {action}
      </div>
      {isOpen && children}
    </section>
  );
}

function NewBranchButton() {
  const { newBranch } = useSidebarActions();
  return (
    <button className="icon-btn" title="New branch" aria-label="New branch" disabled={newBranch.disabled} onClick={newBranch.run}>
      <Icon name="plus" size={14} />
    </button>
  );
}
