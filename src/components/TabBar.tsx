// Repository tab bar at the top of the window. Click switches repository, × or middle-click closes, right-click menu, + opens another repository.
// Dragging empty space moves the window. With the sidebar collapsed, the traffic-light slot and the expand-sidebar button come first.
import { Icon } from "@/components/Icon";
import { useContextMenu, type MenuEntry } from "@/context/MenuContext";
import { useRunCommand } from "@/context/ShortcutContext";
import type { RepoTabs } from "@/hooks/useRepoTabs";
import { SidebarToggle, useSidebarToggle } from "@/hooks/useSidebarToggle";
import { api } from "@/lib/api";
import { appApi } from "@/lib/apiApp";
import { shortParent, splitPath } from "@/lib/format";
import { IS_MAC, keyLabel, tabKeyLabel } from "@/lib/shortcuts";

interface TabBarProps {
  tabs: RepoTabs;
  showDone: (text: string) => void;
  showError: (text: string) => void;
}

/** Tab right-click menu. */
function tabItems(path: string, props: TabBarProps): MenuEntry[] {
  const { tabs, showDone, showError } = props;
  const at = tabs.tabs.indexOf(path);
  const copy = () => void navigator.clipboard.writeText(path).then(() => showDone("Copied the path."), () => showError("Couldn't copy the path."));
  return [
    { label: "Close tab", run: () => tabs.close([path]), hint: path === tabs.active ? keyLabel("close_repo") : undefined },
    { label: "Close other tabs", run: () => tabs.close(tabs.tabs.filter((t) => t !== path)), disabled: tabs.tabs.length < 2 },
    { label: "Close tabs to the right", run: () => tabs.close(tabs.tabs.slice(at + 1)), disabled: at === tabs.tabs.length - 1 },
    "separator",
    { label: IS_MAC ? "Reveal in Finder" : "Show in Explorer", run: () => void appApi.revealFile(path, "").then((r) => !r.success && showError(r.error)) },
    { label: "Copy path", run: copy },
  ];
}

/** + menu: recent repositories not in a tab, then choose folder and clone. */
async function addItems(tabs: RepoTabs, clone: () => void): Promise<MenuEntry[]> {
  const res = await api.fetchRecentRepos();
  const others = (res.success ? res.data : []).filter((p) => !tabs.tabs.includes(p));
  return [
    ...others.map((p): MenuEntry => ({ label: splitPath(p).name, hint: shortParent(p), run: () => void tabs.open(p) })),
    ...(others.length ? ["separator" as const] : []),
    { label: "Open repository…", run: () => void tabs.pick(), hint: keyLabel("open_repo") },
    { label: "Clone repository…", run: clone },
  ];
}

/** Tabs with the same name get their parent folder appended to tell them apart. */
function hintsOf(tabs: string[]): Map<string, string> {
  const names = tabs.map((t) => splitPath(t).name);
  return new Map(tabs.map((t, i) => [t, names.filter((n) => n === names[i]).length > 1 ? shortParent(t) : ""]));
}

function useAddMenu(tabs: RepoTabs) {
  const { openMenuAt } = useContextMenu();
  const run = useRunCommand();
  return async (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    openMenuAt(r.left, r.bottom + 4, await addItems(tabs, () => run("clone_repo")));
  };
}

export function TabBar(props: TabBarProps) {
  const { tabs } = props;
  const { openMenu } = useContextMenu();
  const { isCollapsed } = useSidebarToggle();
  const openAdd = useAddMenu(tabs);
  const hints = hintsOf(tabs.tabs);
  return (
    <div className={isCollapsed ? "tabbar tabbar--lead" : "tabbar"} role="tablist" aria-label="Open repositories" data-tauri-drag-region>
      {isCollapsed && <SidebarToggle />}
      {tabs.tabs.map((path, i) => (
        <RepoTab key={path} path={path} hint={hints.get(path) ?? ""} keys={i < 9 ? tabKeyLabel(i + 1) : ""} isActive={path === tabs.active}
          onSelect={() => path !== tabs.active && void tabs.open(path)} onClose={() => tabs.close([path])} onMenu={(e) => openMenu(e, tabItems(path, props))} />
      ))}
      <button className="icon-btn tabbar__add" onClick={(e) => void openAdd(e)} title="Open another repository" aria-label="Open another repository" data-keys={keyLabel("open_repo")}><Icon name="plus" size={14} /></button>
      <span className="tabbar__drag" data-tauri-drag-region />
    </div>
  );
}

interface RepoTabProps {
  path: string;
  hint: string;
  /** Shortcut that jumps here (⌃1…), shown in the tooltip. */
  keys: string;
  isActive: boolean;
  onSelect: () => void;
  onClose: () => void;
  onMenu: (e: React.MouseEvent) => void;
}

function RepoTab({ path, hint, keys, isActive, onSelect, onClose, onMenu }: RepoTabProps) {
  return (
    <div className={isActive ? "repo-tab repo-tab--active" : "repo-tab"} role="tab" aria-selected={isActive} tabIndex={0} title={keys ? `${path} (${keys})` : path} data-keys={keys || undefined}
      onClick={onSelect} onAuxClick={(e) => e.button === 1 && onClose()} onContextMenu={onMenu}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect()}>
      <span className="repo-tab__name">{splitPath(path).name}{hint && <span className="repo-tab__hint">{hint}</span>}</span>
      <button className="repo-tab__close" tabIndex={-1} aria-label={`Close ${splitPath(path).name}`} title="Close tab"
        onClick={(e) => { e.stopPropagation(); onClose(); }}><Icon name="close" size={12} /></button>
    </div>
  );
}
