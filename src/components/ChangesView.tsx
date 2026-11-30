// Changes: file groups and commit box on the left, diff on the right.
import { CommitBox } from "@/components/CommitBox";
import { DiffPanel } from "@/components/DiffPanel";
import { FileGroup } from "@/components/FileGroup";
import { useFileActions } from "@/components/fileMenus";
import { Icon } from "@/components/Icon";
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { useCommandHandlers, useRunCommand } from "@/context/ShortcutContext";
import { useChangeKeys } from "@/hooks/useChangeKeys";
import { useChangeSelection, type ChangeSelection } from "@/hooks/useChangeSelection";
import { ColumnGrip, FILE_LIST_COLUMN } from "@/hooks/useColumnResize";
import { useWorkCommands } from "@/hooks/useWorkCommands";
import { keyLabel } from "@/lib/shortcuts";
import type { Status } from "@/lib/types";

/** Selected files (one is current: its diff is shown). The "Open in editor" command opens the current file. */
function useFileSelection(status: Status | null) {
  const sel = useChangeSelection(status);
  const { openFile } = useWorkCommands();
  useCommandHandlers({ open_file: () => sel.current && void openFile(sel.current.file.path) });
  useChangeKeys(status, sel);
  return sel;
}

export function ChangesView() {
  const status = useRepo().data.status;
  const sel = useFileSelection(status);
  if (!status) return <div className="empty-state">Reading the repository…</div>;
  return (
    <div className="changes">
      <div className="changes__left">
        <ColumnGrip spec={FILE_LIST_COLUMN} label="Resize file list" />
        <ListBar />
        <div className="changes__lists">
          <FileGroups status={status} sel={sel} />
        </div>
        <CommitBox />
      </div>
      <DiffPanel selection={sel.current} selectedCount={sel.count} />
    </div>
  );
}

/** List/tree toggle. Saved to settings so it opens the same way next time. */
function ListBar() {
  const { settings, saveSettings } = useSettings();
  const pick = (treeView: boolean) => () => void saveSettings({ ...settings, treeView });
  const run = useRunCommand();
  const hint = keyLabel("toggle_tree");
  return (
    <div className="listbar">
      <span className="listbar__title">Working tree</span>
      <button className="icon-btn" onClick={() => run("restore_discarded")} title="Restore discarded changes" aria-label="Restore discarded changes"><Icon name="history" size={14} /></button>
      <div className="segs segs--icons" role="group" aria-label="File layout">
        <button className={settings.treeView ? "seg" : "seg seg--active"} onClick={pick(false)} title={`Show as list (${hint})`} aria-label="Show as list"><Icon name="list" size={14} /></button>
        <button className={settings.treeView ? "seg seg--active" : "seg"} onClick={pick(true)} title={`Show as tree (${hint})`} aria-label="Show as tree"><Icon name="tree" size={14} /></button>
      </div>
    </div>
  );
}

interface FileGroupsProps {
  status: Status;
  sel: ChangeSelection;
}

function FileGroups({ status, sel }: FileGroupsProps) {
  const { settings } = useSettings();
  const actions = useFileActions(() => sel.set(null));
  const shared = { sel, actions, asTree: settings.treeView };
  return (
    <>
      <FileGroup {...shared} kind="conflicts" title="Conflicts" files={status.conflicted} />
      <FileGroup {...shared} kind="unstaged" title="Unstaged" files={status.unstaged} emptyText="No changes in the working tree" />
      <FileGroup {...shared} kind="staged" title="Staged" files={status.staged} emptyText="Stage files to include them in the next commit" />
    </>
  );
}
