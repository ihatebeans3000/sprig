// View switcher at the top of the sidebar (above the filter): changes, history, files. Same as ⌘1 / ⌘2 / ⌘3.
import { Icon, type IconName } from "@/components/Icon";
import { useRepo, type View } from "@/context/RepoContext";
import { keyLabel } from "@/lib/shortcuts";

function changeCount(st: ReturnType<typeof useRepo>["data"]["status"]): number {
  return st ? st.staged.length + st.unstaged.length + st.conflicted.length : 0;
}

export function SidebarNav() {
  const { view, setView, data } = useRepo();
  const item = (id: View, label: string, icon: IconName, shortcut: string, count?: number) => (
    <button className={view === id ? "side-nav__item side-nav__item--active" : "side-nav__item"} onClick={() => setView(id)}
      aria-current={view === id ? "page" : undefined} title={`${label} (${keyLabel(shortcut)})`} data-keys={keyLabel(shortcut)}>
      <Icon name={icon} size={15} />
      <span className="side-nav__label">{label}</span>
      {!!count && <span className="side-nav__count">{count}</span>}
    </button>
  );
  return (
    <nav className="side-nav" aria-label="View">
      {item("changes", "Changes", "changes", "view_changes", changeCount(data.status))}
      {item("history", "History", "history", "view_history")}
      {item("files", "Files", "folder", "view_files")}
    </nav>
  );
}
