// One "Conflicts" / "Unstaged" / "Staged" group. Shown as a list or a folder tree.
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { useFileMenuItems, type FileActions, type GroupKind } from "@/components/fileMenus";
import { useContextMenu } from "@/context/MenuContext";
import type { ChangeSelection, ClickMods } from "@/hooks/useChangeSelection";
import { buildFileRows } from "@/lib/fileTree";
import { labelOfKind, markOfKind, splitPath } from "@/lib/format";
import type { DiffSource, FileChange } from "@/lib/types";

export interface FileGroupProps {
  kind: GroupKind;
  title: string;
  files: FileChange[];
  sel: ChangeSelection;
  asTree: boolean;
  actions: FileActions;
  emptyText?: string;
}

const SOURCE: Record<GroupKind, DiffSource> = { conflicts: "unstaged", unstaged: "unstaged", staged: "staged" };

/** New untracked files get their own diff. */
function sourceOf(file: FileChange, kind: GroupKind): DiffSource {
  return file.kind === "untracked" ? "untracked" : SOURCE[kind];
}

/** Inline row buttons: ours/theirs for conflicts, stage/unstage otherwise. */
function quickActions(kind: GroupKind, a: FileActions): { label: string; run: (files: FileChange[]) => void }[] {
  if (kind === "conflicts") return [{ label: "Ours", run: a.useOurs }, { label: "Theirs", run: a.useTheirs }];
  if (kind === "staged") return [{ label: "Unstage", run: a.unstage }];
  return [{ label: "Stage", run: a.stage }];
}

/** The group's bulk button: "Stage 3 selected" when two or more of its files are selected, else "Stage all".
 *  A single selected file is just the one being looked at, so the button keeps acting on the whole list. */
function bulkOf(kind: GroupKind, files: FileChange[], sel: ChangeSelection): { label: string; files: FileChange[] } | null {
  if (kind === "conflicts" || files.length === 0) return null;
  const picked = files.filter((f) => sel.isSelected({ file: f, source: sourceOf(f, kind) }));
  const verb = kind === "staged" ? "Unstage" : "Stage";
  return picked.length >= 2 ? { label: `${verb} ${picked.length} selected`, files: picked } : { label: `${verb} all`, files };
}

export function FileGroup(props: FileGroupProps) {
  const { kind, title, files, emptyText, actions, sel } = props;
  if (files.length === 0 && !emptyText) return null;
  const bulk = bulkOf(kind, files, sel);
  return (
    <section className="group">
      <div className="group__head">
        <span className="group__title">{title}</span>
        <span className="group__count">{files.length}</span>
        {bulk && <button className="btn btn--ghost btn--small" onClick={() => (kind === "staged" ? actions.unstage : actions.stage)(bulk.files)}>{bulk.label}</button>}
      </div>
      {files.length === 0 ? <div className="group__empty">{emptyText}</div> : <FileRows {...props} />}
    </section>
  );
}

function useCollapsedDirs() {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const toggle = (path: string) => setCollapsed((prev) => {
    const next = new Set(prev);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    return next;
  });
  return { collapsed, toggle };
}

/** Right-clicking a selected row acts on every selected file of its list; any other row acts on itself. */
function menuFiles(sel: ChangeSelection, file: FileChange, source: DiffSource): FileChange[] {
  if (!sel.isSelected({ file, source }) || sel.count < 2) return [file];
  const files = sel.inGroup().map((s) => s.file);
  return files.some((f) => f.path === file.path) ? files : [file];
}

function FileRows({ kind, files, asTree, sel, actions }: FileGroupProps) {
  const { collapsed, toggle } = useCollapsedDirs();
  const { openMenu } = useContextMenu();
  const menuItems = useFileMenuItems(actions);
  const menuFor = (picked: FileChange[]) => menuItems(kind, picked, picked.length === 1);
  const quick = quickActions(kind, actions);
  const rows = buildFileRows(files, asTree && kind !== "conflicts", collapsed);
  return (
    <div role="tree">
      {rows.map((row) => row.type === "dir"
        ? <DirRow key={`d:${row.path}`} name={row.name} depth={row.depth} isOpen={!collapsed.has(row.path)} quick={quick}
            onToggle={() => toggle(row.path)} onQuick={(run) => run(row.files)} onMenu={(e) => openMenu(e, menuItems(kind, row.files, false))} />
        : <FileRow key={`f:${row.file.origPath ?? ""}→${row.file.path}`} file={row.file} source={sourceOf(row.file, kind)} depth={row.depth} showDir={!asTree || kind === "conflicts"}
            isSelected={sel.isSelected({ file: row.file, source: sourceOf(row.file, kind) })} quick={quick}
            onSelect={(mods) => sel.click({ file: row.file, source: sourceOf(row.file, kind) }, mods)}
            onQuick={(run) => run([row.file])} onMenu={(e) => openMenu(e, menuFor(menuFiles(sel, row.file, sourceOf(row.file, kind))))} />)}
    </div>
  );
}

type Quick = { label: string; run: (files: FileChange[]) => void }[];

function QuickButtons({ quick, onQuick }: { quick: Quick; onQuick: (run: (files: FileChange[]) => void) => void }) {
  return (
    <span className="row-actions">
      {quick.map((q) => (
        <button key={q.label} className="btn btn--ghost btn--small" onClick={(e) => { e.stopPropagation(); onQuick(q.run); }}>{q.label}</button>
      ))}
    </span>
  );
}

interface DirRowProps {
  name: string;
  depth: number;
  isOpen: boolean;
  quick: Quick;
  onToggle: () => void;
  onQuick: (run: (files: FileChange[]) => void) => void;
  onMenu: (e: React.MouseEvent) => void;
}

function DirRow({ name, depth, isOpen, quick, onToggle, onQuick, onMenu }: DirRowProps) {
  return (
    <div className="file file--dir" style={{ paddingLeft: 12 + depth * 14 }} onClick={onToggle} onContextMenu={onMenu} role="treeitem" aria-expanded={isOpen}>
      <span className={isOpen ? "twist twist--open" : "twist"}><Icon name="chevron" size={12} /></span>
      <span className="file__path">{name}</span>
      <QuickButtons quick={quick} onQuick={onQuick} />
    </div>
  );
}

interface FileRowProps {
  file: FileChange;
  /** Which diff this row shows (read back by the ↑↓ keys). */
  source: DiffSource;
  depth: number;
  showDir: boolean;
  isSelected: boolean;
  quick: Quick;
  /** Click with its modifier keys (⇧ range, ⌘/Ctrl add or remove). */
  onSelect: (mods: ClickMods) => void;
  onQuick: (run: (files: FileChange[]) => void) => void;
  onMenu: (e: React.MouseEvent) => void;
}

function FileRow({ file, source, depth, showDir, isSelected, quick, onSelect, onQuick, onMenu }: FileRowProps) {
  const { dir, name } = splitPath(file.path);
  return (
    <div className={isSelected ? "file file--selected" : "file"} style={{ paddingLeft: 12 + depth * 14 + (showDir ? 0 : 16) }}
      onMouseDown={(e) => e.shiftKey && e.preventDefault()} onClick={(e) => onSelect(e)}
      onDoubleClick={() => quick.length === 1 && onQuick(quick[0].run)} onContextMenu={onMenu} role="treeitem" aria-selected={isSelected} data-path={file.path} data-source={source}>
      <span className={`file__mark k-${file.kind}`} title={labelOfKind(file.kind)}>{markOfKind(file.kind)}</span>
      <span className="file__path" title={file.origPath ? `${file.origPath} → ${file.path}` : file.path}>
        {name} {showDir && <span className="file__dir">{dir}</span>}
      </span>
      <QuickButtons quick={quick} onQuick={onQuick} />
    </div>
  );
}
