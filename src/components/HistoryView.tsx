// Commit history: list with the graph on top, commit detail below when selected.
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { SelectionDetail } from "@/components/commit/CommitDetail";
import { CommitFilterBar, useCommitFilter } from "@/components/CommitFilter";
import { CommitList, type RowActions } from "@/components/CommitList";
import { useCommitMenu, useMultiCommitMenu } from "@/components/commitMenu";
import { useStashMenu } from "@/components/sidebarMenus";
import { Icon, type IconName } from "@/components/Icon";
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { splitPath } from "@/lib/format";
import { useHistory } from "@/hooks/useHistory";
import { useCommitSelection } from "@/hooks/useCommitSelection";
import { useHistorySplit } from "@/hooks/useHistorySplit";
import { useHiddenRefs } from "@/hooks/useHiddenRefs";
import { useCommitCommands } from "@/hooks/useCommitCommands";
import { useWorkCommands } from "@/hooks/useWorkCommands";
import { layoutGraph } from "@/lib/graph";
import { isStashRow, withStashRows } from "@/lib/stashRows";
import { isAppKeyTarget, isPlainKey } from "@/lib/keyGuard";
import type { Commit, HistoryTarget, StashEntry } from "@/lib/types";

/** Loaded history plus the stashes (not in a file's history: a stash may not touch that file). Paging still counts the backend's rows. */
function useHistoryWithStashes() {
  const { repo, historyKey, historyTarget, notifyError, data } = useRepo();
  const hidden = useHiddenRefs();
  const isTopo = useSettings().settings.graphOrder === "topo";
  const loaded = useHistory(repo.root, historyTarget, historyKey, notifyError, hidden.list, isTopo);
  const hasStashes = !historyTarget.path;
  const commits = useMemo(() => (hasStashes ? withStashRows(loaded.commits, data.stashes) : loaded.commits), [hasStashes, loaded.commits, data.stashes]);
  return { commits, isDone: loaded.isDone, loadNextPage: loaded.loadNextPage, isForTarget: loaded.isForTarget };
}

/** History (page loading), graph, selected commit, parent/child navigation. */
function useHistoryState() {
  const { historyTarget, setHistoryTarget } = useRepo();
  const { commits, isDone, loadNextPage, isForTarget } = useHistoryWithStashes();
  const graph = useMemo(() => layoutGraph(commits), [commits]);
  const filter = useCommitFilter(commits, graph, isDone, loadNextPage);
  // While filtering, Shift ranges stay within visible commits (so hidden commits never become cherry-pick/revert targets)
  const selection = useCommitSelection(filter.commits);
  useSelectionReset(historyTarget, commits, selection.select);
  useFocusRequest({ commits, isDone, isForTarget, loadNextPage, select: selection.select, setTarget: setHistoryTarget });
  const jumpTo = makeJump(commits, selection.select, setHistoryTarget);
  return { historyTarget, setHistoryTarget, commits, isDone, loadNextPage, selection, jumpTo, filter };
}

type SelectionState = ReturnType<typeof useCommitSelection>;

/** The stash a stash row stands for. */
function useStashOfRow(): (commit: Commit) => StashEntry | undefined {
  const { data } = useRepo();
  return (commit) => (isStashRow(commit) ? data.stashes.find((s) => s.oid === commit.oid) : undefined);
}

/**
 * Row click (several with ⌘/Shift), double-click (check out; a stash row applies the stash) and right-click: on one of
 * several selected commits the multi-commit menu (stash rows left out), otherwise that row's own menu (a stash's for a stash row).
 */
function useRowActions(selection: SelectionState, loaded: Commit[]): RowActions {
  const openCommitMenu = useCommitMenu();
  const openMultiMenu = useMultiCommitMenu();
  const openStashMenu = useStashMenu();
  const { checkoutHere } = useCommitCommands();
  const { applyStash } = useWorkCommands();
  const stashOf = useStashOfRow();
  return {
    click: selection.click,
    open: (c) => { const stash = stashOf(c); void (stash ? applyStash(stash, false) : checkoutHere(c)); },
    menu: (e, c) => {
      const commits = selection.picked.filter((p) => !isStashRow(p));
      if (commits.length > 1 && selection.oids.has(c.oid) && !isStashRow(c)) return openMultiMenu(e, commits);
      selection.select(c);
      const stash = stashOf(c);
      if (stash) openStashMenu(e, stash);
      else if (!isStashRow(c)) openCommitMenu(e, c, loaded);
    },
  };
}

/** One or many, the same detail view renders (so no blank view flashes in between). */
function DetailPane({ selection, commits, onJump }: { selection: SelectionState; commits: Commit[]; onJump: (oid: string) => void }) {
  const picked = selection.picked.length > 1 ? selection.picked : selection.primary ? [selection.primary] : [];
  if (picked.length === 0) return null;
  return <SelectionDetail picked={picked} childOidsOf={(oid) => childrenOf(commits, oid)} onJump={onJump} onClose={() => selection.select(null)} />;
}

/** Esc closes the commit detail, unless focus is in a text field or editor, or a dialog, menu or the palette takes Esc. */
function useEscapeToClose(isOpen: boolean, close: () => void) {
  const latest = useRef(close);
  useLayoutEffect(() => { latest.current = close; });
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || !isPlainKey(e) || !isAppKeyTarget(e)) return;
      e.preventDefault();
      latest.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen]);
}

export function HistoryView() {
  const { historyTarget, setHistoryTarget, commits, isDone, loadNextPage, selection, jumpTo, filter } = useHistoryState();
  const rowActions = useRowActions(selection, commits);
  const splitBox = useRef<HTMLDivElement>(null);
  const split = useHistorySplit(splitBox);
  const isOpen = !!selection.primary || selection.picked.length > 1;
  useEscapeToClose(isOpen, () => selection.select(null));
  return (
    <div className="historyview">
      <HistoryBar target={historyTarget} onChange={setHistoryTarget}><CommitFilterBar filter={filter} /></HistoryBar>
      <div ref={splitBox} className={isOpen ? "historyview__split historyview__split--open" : "historyview__split"}
        style={{ "--history-split": `${split.split}%` } as React.CSSProperties}>
        <CommitList commits={filter.commits} graph={filter.graph} isDone={isDone && !filter.isScanning} selected={selection.primary} selectedOids={selection.oids}
          onSelect={selection.select} rowActions={rowActions} onLoadMore={loadNextPage} />
        {isOpen && <SplitGrip onDrag={split.startDrag} onReset={split.reset} />}
        {isOpen && <DetailPane selection={selection} commits={commits} onJump={jumpTo} />}
      </div>
    </div>
  );
}

/**
 * Clears the selection when the target changes. If the target is a single commit (a hash picked in search or stashes),
 * selects it once when it shows up as the first row.
 */
function useSelectionReset(target: HistoryTarget, commits: Commit[], setSelected: (c: Commit | null) => void) {
  const pendingOid = useRef<string | null>(null);
  useEffect(() => {
    setSelected(null);
    pendingOid.current = target.rev && /^[0-9a-f]{40}$/.test(target.rev) ? target.rev : null;
  }, [target, setSelected]);
  useEffect(() => {
    if (!pendingOid.current || commits[0]?.oid !== pendingOid.current) return;
    setSelected(commits[0]);
    pendingOid.current = null;
  }, [commits, setSelected]);
}

const isOid = (rev: string) => /^[0-9a-f]{40}$/.test(rev);

/** Filter chip text and icon: file history, from a commit, a single branch or tag. */
function filterLabel(target: HistoryTarget, tags: string[]): { icon: IconName; text: string; title: string } {
  if (target.path) return { icon: "file", text: splitPath(target.path).name, title: `History of ${target.path}` };
  const rev = target.rev ?? "";
  if (isOid(rev)) return { icon: "commit", text: `From ${rev.slice(0, 8)}`, title: `Commits reachable from ${rev}` };
  const isTag = tags.includes(rev);
  return { icon: isTag ? "tag" : "branch", text: `Only ${rev}`, title: `Only commits reachable from ${isTag ? "tag" : "branch"} ${rev}` };
}

function FilterChip({ target, onClear }: { target: HistoryTarget; onClear: () => void }) {
  const { data } = useRepo();
  const { settings } = useSettings();
  const label = filterLabel(target, data.tags.map((t) => t.name));
  const back = settings.historyScope === "all" ? "all branches" : "the current branch";
  return (
    <span className="chip" title={label.title}>
      <Icon name={label.icon} size={12} />
      <span className="chip__text">{label.text}</span>
      <button className="chip__x" aria-label={`Show ${back}`} title={`Show ${back}`} onClick={onClear}><Icon name="close" size={12} /></button>
    </span>
  );
}

function SplitGrip({ onDrag, onReset }: { onDrag: (e: React.PointerEvent<HTMLDivElement>) => void; onReset: () => void }) {
  return (
    <div className="hsplit">
      <div className="hsplit__grip" role="separator" aria-orientation="horizontal" aria-label="Resize commit details"
        title="Drag to resize. Double-click to reset." onPointerDown={onDrag} onDoubleClick={onReset} />
    </div>
  );
}

const MAX_EXTRA_PAGES = 10;

interface FocusArgs {
  commits: Commit[];
  isDone: boolean;
  /** False while the commits are still the previous target's (just switched to all branches or one branch). */
  isForTarget: boolean;
  loadNextPage: () => void;
  select: (c: Commit) => void;
  setTarget: (t: HistoryTarget) => void;
}

/**
 * "Go to this commit" request from the sidebar or search. Selects it if already loaded, else loads more pages to find it.
 * If still missing (a very old commit), opens history from that commit. Waits for the target the request switched to,
 * so the previous target's commits never count as "missing".
 */
function useFocusRequest({ commits, isDone, isForTarget, loadNextPage, select, setTarget }: FocusArgs) {
  const { focus } = useRepo();
  const handled = useRef(0);
  const extraPages = useRef(0);
  useEffect(() => {
    if (!focus || focus.seq === handled.current || !isForTarget || (commits.length === 0 && !isDone)) return;
    const hit = commits.find((c) => c.oid === focus.oid);
    if (!hit && !isDone && extraPages.current < MAX_EXTRA_PAGES) { extraPages.current += 1; loadNextPage(); return; }
    handled.current = focus.seq;
    extraPages.current = 0;
    if (hit) select(hit);
    else setTarget({ all: false, rev: focus.oid, path: null });
  }, [focus, commits, isDone, isForTarget, loadNextPage, select, setTarget]);
}

/** Jump to a parent/child commit: selects it if already loaded, else opens history from that commit. */
function makeJump(commits: Commit[], select: (c: Commit) => void, setTarget: (t: HistoryTarget) => void) {
  return (oid: string) => {
    const hit = commits.find((c) => c.oid === oid);
    if (hit) select(hit);
    else setTarget({ all: false, rev: oid, path: null });
  };
}

/** Loaded commits that have this commit as a parent (its children). */
function childrenOf(commits: Commit[], oid: string): string[] {
  return commits.filter((c) => c.parents.includes(oid)).map((c) => c.oid);
}

/** Notes hidden branches, if any; clicking shows them all again. */
function HiddenNote() {
  const { list, showAll } = useHiddenRefs();
  if (list.length === 0) return null;
  return (
    <button className="hidden-note" onClick={showAll} title={`Hidden from history:\n${list.join("\n")}\n\nClick to show all`}>
      <Icon name="eyeOff" size={13} /> {list.length} hidden <span className="hidden-note__show">Show all</span>
    </button>
  );
}

function HistoryBar({ target, onChange, children }: { target: HistoryTarget; onChange: (t: HistoryTarget) => void; children?: React.ReactNode }) {
  const { settings } = useSettings();
  const scope = (all: boolean) => (
    <button className={!target.rev && !target.path && target.all === all ? "seg seg--active" : "seg"}
      onClick={() => onChange({ all, rev: null, path: null })}>
      {all ? "All branches" : "Current branch"}
    </button>
  );
  return (
    <div className="historybar">
      <div className="segs">{scope(true)}{scope(false)}</div>
      {target.all && !target.rev && !target.path && <HiddenNote />}
      {(target.rev || target.path) && (
        <FilterChip target={target} onClear={() => onChange({ all: settings.historyScope === "all", rev: null, path: null })} />
      )}
      {children}
    </div>
  );
}
