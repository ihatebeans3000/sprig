// Files view state: what is viewed (working tree or a commit), selected file, expanded folders, active tab.
// Collapsing the sidebar unmounts it entirely, so this lives on the repo screen (RepoScreen) to keep the state.
// Before switching file or revision, asks about unsaved edits (confirmLeave).
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { JumpTarget } from "@/components/files/CodeEditor";
import type { TermHighlight } from "@/lib/editorTerm";
import { confirmLeave } from "@/lib/unsavedGuard";

/** preview: an SVG drawn as a picture (Files view offers it for .svg only). */
export type FileTab = "content" | "history" | "blame" | "preview";

interface FilesValue {
  /** null = working tree; otherwise that commit (read-only). */
  rev: string | null;
  selected: string | null;
  expanded: Set<string>;
  tab: FileTab;
  openFile: (path: string) => void;
  /** true if switched (false if the user chose to keep unsaved edits). */
  browseAt: (rev: string | null, path?: string | null) => Promise<boolean>;
  toggleDir: (dir: string) => void;
  setExpanded: (dirs: Set<string>) => void;
  setTab: (tab: FileTab) => void;
  /** Line picked from find results. When the editor opens that file, it jumps to the line and selects the match. */
  jump: (JumpTarget & { path: string }) | null;
  /** With how.highlight, highlights every match in that file (⌘⇧F and sidebar find results). */
  openAt: (path: string, line: number, query: string, how?: OpenHow) => void;
  /** Cleared once the editor has jumped (so reopening or reloading doesn't jump again or steal focus). */
  consumeJump: (seq: number) => void;
  /** ⌘⇧F pressed in another view: once the Files view opens, opens the Find in Files dialog with this scope. */
  findRequest: { scope: "project" | "file"; seq: number } | null;
  requestFind: (scope: "project" | "file") => void;
  /** Stacks the position before each go to definition (⌘+click); ⌘[ goes back. */
  pushBack: (path: string, line: number) => void;
  goBack: () => void;
  canGoBack: boolean;
  /** Match text to highlight in a file opened from find results. Cleared by Esc or opening another file. */
  term: (TermHighlight & { path: string }) | null;
  clearTerm: () => void;
}

export interface OpenHow {
  regex?: boolean;
  caseSensitive?: boolean;
  wholeWord?: boolean;
  highlight?: boolean;
}

const FilesContext = createContext<FilesValue | null>(null);

/** a/b/c.txt → a, a/b (folders to expand so the file shows in the tree). */
export function parentDirs(path: string): string[] {
  const parts = path.split("/").slice(0, -1);
  return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
}

function useFileSelection() {
  const [rev, setRev] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const reveal = (path: string) => setExpanded((e) => new Set([...e, ...parentDirs(path)]));
  const openFile = (path: string) => {
    if (path === selected) return;
    void confirmLeave().then((ok) => { if (ok) { setSelected(path); reveal(path); } });
  };
  const browseAt = async (next: string | null, path: string | null = selected) => {
    if (!(await confirmLeave())) return false;
    setRev(next);
    setSelected(path);
    if (path) reveal(path);
    return true;
  };
  return { rev, selected, expanded, setExpanded, openFile, browseAt };
}

/** Match text to highlight in a file opened from find results. Cleared on moving to another file. */
function useSearchTerm(selected: string | null) {
  const [term, setTerm] = useState<FilesValue["term"]>(null);
  useEffect(() => { setTerm((t) => (t && t.path !== selected ? null : t)); }, [selected]);
  return { term, setTerm, clearTerm: useCallback(() => setTerm(null), []) };
}

/** Jump to a line from find results. */
function useSearchJumps(openFile: (path: string) => void, setTab: (tab: FileTab) => void, setTerm: (t: FilesValue["term"]) => void) {
  const [jump, setJump] = useState<FilesValue["jump"]>(null);
  const openAt: FilesValue["openAt"] = (path, line, query, how = {}) => {
    const { highlight, ...match } = how;
    openFile(path);
    setTab("content");
    setJump((j) => ({ path, line, query, ...match, seq: (j?.seq ?? 0) + 1 }));
    if (highlight) setTerm(query ? { path, query, ...match } : null);
  };
  const consumeJump = (seq: number) => setJump((j) => (j?.seq === seq ? null : j));
  const [findRequest, setFindRequest] = useState<FilesValue["findRequest"]>(null);
  const requestFind = (scope: "project" | "file") => setFindRequest((r) => ({ scope, seq: (r?.seq ?? 0) + 1 }));
  return { jump, openAt, consumeJump, findRequest, requestFind };
}

/** Positions before each go to definition. ⌘[ steps back one at a time. */
function useBackStack(openAt: FilesValue["openAt"]) {
  const [backStack, setBackStack] = useState<{ path: string; line: number }[]>([]);
  const pushBack = (path: string, line: number) => setBackStack((s) => [...s.slice(-49), { path, line }]);
  const goBack = () => {
    const last = backStack[backStack.length - 1];
    if (!last) return;
    setBackStack((s) => s.slice(0, -1));
    openAt(last.path, last.line, "");
  };
  return { pushBack, goBack, canGoBack: backStack.length > 0 };
}

export function FilesProvider({ children }: { children: ReactNode }) {
  const sel = useFileSelection();
  const [tab, setTab] = useState<FileTab>("content");
  const { term, setTerm, clearTerm } = useSearchTerm(sel.selected);
  const search = useSearchJumps(sel.openFile, setTab, setTerm);
  const back = useBackStack(search.openAt);
  const { setExpanded } = sel;
  const toggleDir = useCallback((dir: string) => setExpanded((e) => {
    const next = new Set(e);
    if (!next.delete(dir)) next.add(dir);
    return next;
  }), [setExpanded]);
  return <FilesContext.Provider value={{ ...sel, ...search, ...back, term, clearTerm, tab, setTab, toggleDir }}>{children}</FilesContext.Provider>;
}

export function useFiles(): FilesValue {
  const value = useContext(FilesContext);
  if (!value) throw new Error("useFiles needs FilesProvider");
  return value;
}
