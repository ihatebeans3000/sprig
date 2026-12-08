// File tree in the sidebar (files view). Name search box on top, folder tree below (renders only visible rows).
// Typing in the search box lists matching files instead of the tree. Changed files get a status letter (M, A, ?) and color; folders with changes get a dot.
// "Changes since" under the search box picks what counts as changed: since the last commit, or since the branch started.
import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useMemo, useRef, useState } from "react";
import { indentOf } from "@/components/BranchTree";
import { CompareBar } from "@/components/files/CompareBar";
import { FileSearchResults } from "@/components/files/FileSearch";
import { useFileTreeMenu } from "@/components/files/fileTreeMenu";
import { Icon } from "@/components/Icon";
import { useFilesCompare } from "@/context/FilesCompareContext";
import { useFiles } from "@/context/FilesContext";
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { api } from "@/lib/api";
import { markOfKind } from "@/lib/format";
import { buildTree, changeMarks, visibleRows, type TreeRow } from "@/lib/repoTree";
import { DENSITY_ROWS } from "@/lib/themePresets";
import type { ChangeKind, RepoFile } from "@/lib/types";

/** File list. Keeps the previous list while reloading. */
function useRepoFiles(): { files: RepoFile[] | null; error: string | null } {
  const { repo, reloadKey } = useRepo();
  const { rev } = useFiles();
  const [state, setState] = useState<{ files: RepoFile[] | null; error: string | null }>({ files: null, error: null });
  useEffect(() => {
    let isStale = false;
    void api.listFiles(repo.root, rev).then((res) => !isStale && setState(res.success ? { files: res.data, error: null } : { files: null, error: res.error }));
    return () => { isStale = true; };
  }, [repo.root, rev, reloadKey]);
  return state;
}

function useRows(files: RepoFile[]): TreeRow[] {
  const { expanded } = useFiles();
  const tree = useMemo(() => buildTree(files), [files]);
  return useMemo(() => visibleRows(tree, expanded), [tree, expanded]);
}

/** Marks from the working tree's status, or what the branch changed since it started (Changes since: branch). */
function useTreeMarks() {
  const { data } = useRepo();
  const { mode, start } = useFilesCompare();
  const branchFiles = mode === "branch" ? start?.files : undefined;
  return useMemo(() => changeMarks(data.status, branchFiles), [data.status, branchFiles]);
}

export function FileTree() {
  const { files, error } = useRepoFiles();
  const { rev } = useFiles();
  const [query, setQuery] = useState("");
  const body = files ? (query.trim() ? <FileSearchResults files={files} query={query} /> : <TreeList files={files} />) : <div className="side-empty">Reading files…</div>;
  return (
    <>
      <div className="sidebar__filter">
        <Icon name="search" size={14} />
        <input placeholder="Search file names and code" value={query} onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setQuery("")} aria-label="Search file names and code" spellCheck={false} />
      </div>
      {!rev && <CompareBar />}
      {error ? <div className="side-empty">{error}</div> : body}
    </>
  );
}

function TreeList({ files }: { files: RepoFile[] }) {
  const rows = useRows(files);
  const scroller = useRef<HTMLDivElement>(null);
  const { settings } = useSettings();
  const height = (DENSITY_ROWS[settings.density] ?? DENSITY_ROWS.regular).row;
  const list = useVirtualizer({ count: rows.length, getScrollElement: () => scroller.current, estimateSize: () => height, overscan: 20 });
  const marks = useTreeMarks();
  if (rows.length === 0) return <div className="side-empty">No files</div>;
  return (
    <div className="sidebar__scroll file-tree" ref={scroller} role="tree" aria-label="Files">
      <div style={{ height: list.getTotalSize(), position: "relative" }}>
        {list.getVirtualItems().map((item) => (
          <TreeRowView key={item.key} row={rows[item.index]} top={item.start} height={height} change={marks} showDir={false} />
        ))}
      </div>
    </div>
  );
}

interface TreeRowProps {
  row: TreeRow;
  top: number;
  height: number;
  change: { files: Map<string, ChangeKind>; dirs: Set<string> };
  showDir: boolean;
}

function TreeRowView({ row, top, height, change, showDir }: TreeRowProps) {
  const { selected, openFile, toggleDir } = useFiles();
  const openMenu = useFileTreeMenu();
  const style = { position: "absolute" as const, top, left: 0, right: 0, height, paddingLeft: indentOf(row.depth) + (row.type === "dir" ? 4 : 20) };
  if (row.type === "dir") {
    return (
      <div className="side-row side-row--folder" style={style} role="treeitem" aria-expanded={row.isOpen} onClick={() => toggleDir(row.path)} onContextMenu={(e) => openMenu(e, row.path, true)}>
        <span className={row.isOpen ? "twist twist--open" : "twist"}><Icon name="chevron" size={12} /></span>
        <Icon name="folder" size={14} />
        <span className="side-row__name">{row.name}</span>
        {change.dirs.has(row.path) && <span className="file-tree__dot" title="Has changes" />}
      </div>
    );
  }
  return <FileRowView row={row} style={style} kind={change.files.get(row.file.path)} isSelected={selected === row.file.path} showDir={showDir} onOpen={openFile} onMenu={openMenu} />;
}

interface FileRowProps {
  row: Extract<TreeRow, { type: "file" }>;
  style: React.CSSProperties;
  kind: ChangeKind | undefined;
  isSelected: boolean;
  showDir: boolean;
  onOpen: (path: string) => void;
  onMenu: (e: React.MouseEvent, path: string, isDir: boolean) => void;
}

function FileRowView({ row, style, kind, isSelected, showDir, onOpen, onMenu }: FileRowProps) {
  const { file } = row;
  const cut = file.path.lastIndexOf("/");
  const cls = ["side-row", "file-tree__file", isSelected && "side-row--shown", kind && `k-${kind}`, file.kind !== "file" && "file-tree__file--special"].filter(Boolean).join(" ");
  return (
    <div className={cls} style={style} role="treeitem" aria-selected={isSelected} onClick={() => onOpen(file.path)} onContextMenu={(e) => onMenu(e, file.path, false)} title={file.path}>
      <Icon name={file.kind === "submodule" ? "worktree" : "file"} size={14} />
      <span className="side-row__name">{showDir ? file.path.slice(cut + 1) : row.name}{showDir && cut > 0 && <span className="file-tree__dir">{file.path.slice(0, cut)}</span>}</span>
      {kind && <span className="file-tree__mark">{markOfKind(kind)}</span>}
    </div>
  );
}
