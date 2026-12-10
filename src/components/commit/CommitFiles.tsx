// A commit's changed files: totals (file count, +/−), list/tree toggle, +/− and a bar per file. ↑↓ moves between them.
// In the tree, clicking a folder folds it (Option/Alt-click: the folders inside it too).
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { useCollapsedDirs } from "@/hooks/useCollapsedDirs";
import { ColumnGrip, FILE_LIST_COLUMN } from "@/hooks/useColumnResize";
import { buildFileRows, type FileRowData } from "@/lib/fileTree";
import { labelOfKind, markOfKind, splitPath } from "@/lib/format";
import { IS_MAC } from "@/lib/shortcuts";
import type { FileChange, FileStat } from "@/lib/types";

interface CommitFilesProps {
  files: FileChange[] | null;
  stats: FileStat[];
  picked: FileChange | null;
  onPick: (file: FileChange) => void;
  /** On change (another commit), redraws the list from the top. */
  scrollKey?: string;
}

function Totals({ files, stats }: { files: FileChange[]; stats: FileStat[] }) {
  const add = stats.reduce((n, s) => n + (s.additions ?? 0), 0);
  const del = stats.reduce((n, s) => n + (s.deletions ?? 0), 0);
  return (
    <span className="cfiles__totals">
      {files.length} {files.length === 1 ? "file" : "files"} <span className="plus">+{add}</span> <span className="minus">−{del}</span>
    </span>
  );
}

/** Five-segment bar like GitHub. Green and red in proportion to additions and deletions. */
function ChangeBar({ stat }: { stat: FileStat | undefined }) {
  if (!stat) return null;
  if (stat.additions === null || stat.deletions === null) return <span className="cbar__bin">bin</span>;
  const total = stat.additions + stat.deletions;
  const filled = Math.min(5, Math.max(total > 0 ? 1 : 0, Math.round(Math.log2(total + 1))));
  const adds = total ? Math.round((stat.additions / total) * filled) : 0;
  return (
    <span className="cbar" title={`+${stat.additions} −${stat.deletions}`}>
      <span className="cbar__num"><span className="plus">+{stat.additions}</span> <span className="minus">−{stat.deletions}</span></span>
      {Array.from({ length: 5 }, (_, i) => <span key={i} className={i < adds ? "cbar__cell plus-bg" : i < filled ? "cbar__cell minus-bg" : "cbar__cell"} />)}
    </span>
  );
}

function useFileKeys(files: FileChange[], picked: FileChange | null, onPick: (f: FileChange) => void) {
  return (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const at = files.findIndex((f) => f.path === picked?.path);
    const next = files[Math.min(files.length - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1)))];
    if (next) onPick(next);
  };
}

export function CommitFiles({ files, stats, picked, onPick, scrollKey }: CommitFilesProps) {
  const [asTree, setTree] = useState(false);
  if (!files) return <div className="cfiles"><div className="cfiles__head muted">Reading…</div></div>;
  const statOf = new Map(stats.map((s) => [s.path, s]));
  return (
    <div className="cfiles">
      <ColumnGrip spec={FILE_LIST_COLUMN} label="Resize file list" />
      <div className="cfiles__head">
        <Totals files={files} stats={stats} />
        <div className="segs segs--icons" role="group" aria-label="File layout">
          <button className={asTree ? "seg" : "seg seg--active"} onClick={() => setTree(false)} aria-label="Show as list"><Icon name="list" size={14} /></button>
          <button className={asTree ? "seg seg--active" : "seg"} onClick={() => setTree(true)} aria-label="Show as tree"><Icon name="tree" size={14} /></button>
        </div>
      </div>
      <FileRows key={scrollKey} files={files} asTree={asTree} statOf={statOf} picked={picked} onPick={onPick} />
    </div>
  );
}

interface FileRowsProps {
  files: FileChange[];
  asTree: boolean;
  statOf: Map<string, FileStat>;
  picked: FileChange | null;
  onPick: (f: FileChange) => void;
}

/** Folding per commit (the list is drawn again for another one). Option/Alt-click folds or opens the folders inside too. */
function useFolding(files: FileChange[]) {
  const { collapsed, toggle, setMany } = useCollapsedDirs();
  const onDir = (e: React.MouseEvent, path: string) => {
    if (!e.altKey) return toggle(path);
    const dirs = buildFileRows(files, true, new Set()).flatMap((r) => (r.type === "dir" ? [r.path] : []));
    setMany(dirs.filter((d) => d === path || d.startsWith(`${path}/`)), !collapsed.has(path));
  };
  return { collapsed, onDir };
}

function FileRows({ files, asTree, statOf, picked, onPick }: FileRowsProps) {
  const { collapsed, onDir } = useFolding(files);
  const rows = buildFileRows(files, asTree, collapsed);
  // ↑↓ go through the files that show, not the ones in folded folders.
  const onKeyDown = useFileKeys(rows.flatMap((r) => (r.type === "file" ? [r.file] : [])), picked, onPick);
  if (files.length === 0) return <div className="group__empty">This commit changes no files.</div>;
  return (
    <div className="cfiles__list" tabIndex={0} onKeyDown={onKeyDown} role="listbox" aria-label="Changed files">
      {rows.map((row) => row.type === "dir"
        ? <DirRow key={`d:${row.path}`} row={row} isOpen={!collapsed.has(row.path)} onClick={(e) => onDir(e, row.path)} />
        : <FileRow key={row.file.path} file={row.file} depth={row.depth} showDir={!asTree} stat={statOf.get(row.file.path)} isPicked={picked?.path === row.file.path} onPick={onPick} />)}
    </div>
  );
}

type DirRowData = Extract<FileRowData, { type: "dir" }>;

/** A folded folder says how many changed files it holds. */
function DirRow({ row, isOpen, onClick }: { row: DirRowData; isOpen: boolean; onClick: (e: React.MouseEvent) => void }) {
  return (
    <div className="file file--dir" style={{ paddingLeft: 12 + row.depth * 14 }} role="treeitem" aria-expanded={isOpen} onClick={onClick}
      title={`${row.path}\n${IS_MAC ? "Option" : "Alt"}-click to fold or open the folders inside too`}>
      <span className={isOpen ? "twist twist--open" : "twist"}><Icon name="chevron" size={12} /></span>
      <Icon name="folder" size={13} />
      <span className="file__path">{row.name}</span>
      {!isOpen && <span className="file__count">{row.files.length} {row.files.length === 1 ? "file" : "files"}</span>}
    </div>
  );
}

function FileRow({ file, depth, showDir, stat, isPicked, onPick }: { file: FileChange; depth: number; showDir: boolean; stat?: FileStat; isPicked: boolean; onPick: (f: FileChange) => void }) {
  const { dir, name } = splitPath(file.path);
  return (
    <div className={isPicked ? "file file--selected" : "file"} style={{ paddingLeft: 12 + depth * 14 }} role="option" aria-selected={isPicked} onClick={() => onPick(file)}
      title={file.origPath ? `${file.origPath} → ${file.path}` : file.path}>
      <span className={`file__mark k-${file.kind}`} title={labelOfKind(file.kind)}>{markOfKind(file.kind)}</span>
      <span className="file__path">{name} {showDir && <span className="file__dir">{dir}</span>}</span>
      <ChangeBar stat={stat} />
    </div>
  );
}
