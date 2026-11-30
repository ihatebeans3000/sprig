// Changes: file groups and commit box on the left, diff on the right.
import { useEffect, useState } from "react";
import { CommitBox } from "@/components/CommitBox";
import { DiffPanel } from "@/components/DiffPanel";
import { FileGroup } from "@/components/FileGroup";
import { useFileActions } from "@/components/fileMenus";
import { Icon } from "@/components/Icon";
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { useCommandHandlers } from "@/context/ShortcutContext";
import { useChangeKeys } from "@/hooks/useChangeKeys";
import { ColumnGrip, FILE_LIST_COLUMN } from "@/hooks/useColumnResize";
import { useWorkCommands } from "@/hooks/useWorkCommands";
import { keyLabel } from "@/lib/shortcuts";
import type { FileSelection, Status } from "@/lib/types";

/** Selected file. Cleared when it disappears; the "Open in editor" command opens this file. */
function useFileSelection(status: Status | null) {
  const [selection, setSelection] = useState<FileSelection | null>(null);
  const { openFile } = useWorkCommands();
  useDropVanishedSelection(status, selection, setSelection);
  useCommandHandlers({ open_file: () => selection && void openFile(selection.file.path) });
  useChangeKeys(status, selection, setSelection);
  return { selection, setSelection };
}

export function ChangesView() {
  const status = useRepo().data.status;
  const { selection, setSelection } = useFileSelection(status);
  if (!status) return <div className="empty-state">Reading the repository…</div>;
  return (
    <div className="changes">
      <div className="changes__left">
        <ColumnGrip spec={FILE_LIST_COLUMN} label="Resize file list" />
        <ListBar />
        <div className="changes__lists">
          <FileGroups status={status} selection={selection} onSelect={setSelection} />
        </div>
        <CommitBox />
      </div>
      <DiffPanel selection={selection} />
    </div>
  );
}

/** Clears the selection when a file is committed or reverted elsewhere and leaves the list, so no stale diff shows. */
function useDropVanishedSelection(status: Status | null, selection: FileSelection | null,
  setSelection: (s: FileSelection | null) => void) {
  useEffect(() => {
    if (!status || !selection) return;
    const list = selection.source === "staged" ? status.staged : [...status.unstaged, ...status.conflicted];
    if (!list.some((f) => f.path === selection.file.path)) setSelection(null);
  }, [status, selection, setSelection]);
}

/** List/tree toggle. Saved to settings so it opens the same way next time. */
function ListBar() {
  const { settings, saveSettings } = useSettings();
  const pick = (treeView: boolean) => () => void saveSettings({ ...settings, treeView });
  const hint = keyLabel("toggle_tree");
  return (
    <div className="listbar">
      <span className="listbar__title">Working tree</span>
      <div className="segs segs--icons" role="group" aria-label="File layout">
        <button className={settings.treeView ? "seg" : "seg seg--active"} onClick={pick(false)} title={`Show as list (${hint})`} aria-label="Show as list"><Icon name="list" size={14} /></button>
        <button className={settings.treeView ? "seg seg--active" : "seg"} onClick={pick(true)} title={`Show as tree (${hint})`} aria-label="Show as tree"><Icon name="tree" size={14} /></button>
      </div>
    </div>
  );
}

interface FileGroupsProps {
  status: Status;
  selection: FileSelection | null;
  onSelect: (selection: FileSelection | null) => void;
}

function FileGroups({ status, selection, onSelect }: FileGroupsProps) {
  const { settings } = useSettings();
  const actions = useFileActions(() => onSelect(null));
  const shared = { selection, onSelect, actions, asTree: settings.treeView };
  return (
    <>
      <FileGroup {...shared} kind="conflicts" title="Conflicts" files={status.conflicted} />
      <FileGroup {...shared} kind="unstaged" title="Unstaged" files={status.unstaged} emptyText="No changes in the working tree" />
      <FileGroup {...shared} kind="staged" title="Staged" files={status.staged} emptyText="Stage files to include them in the next commit" />
    </>
  );
}
