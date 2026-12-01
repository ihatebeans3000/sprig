// Commit list with the graph. Renders only visible rows and loads the next page on reaching the end.
import { useEffect, useRef, useState } from "react";
import { useVirtualizer, type Virtualizer } from "@tanstack/react-virtual";
import { Avatar } from "@/components/Avatar";
import { GraphCell, graphWidth } from "@/components/GraphCell";
import { Icon, type IconName } from "@/components/Icon";
import { ProviderIcon } from "@/components/ProviderIcon";
import { useRepo } from "@/context/RepoContext";
import { useCommitCommands } from "@/hooks/useCommitCommands";
import { useSettings } from "@/context/SettingsContext";
import { graphLookOf, laneColor } from "@/lib/graphLook";
import { remoteInfo } from "@/lib/provider";
import { DENSITY_ROWS } from "@/lib/themePresets";
import { formatDateTime, shortenOid } from "@/lib/format";
import { laneCount, type Graph } from "@/lib/graph";
import type { Provider } from "@/lib/provider";
import type { Commit, CommitRef, Worktree } from "@/lib/types";


/** Row click (several with ⌘/Shift) and right-click. */
export interface RowActions {
  click: (commit: Commit, e: React.MouseEvent) => void;
  menu: (e: React.MouseEvent, commit: Commit) => void;
}

interface CommitListProps {
  commits: Commit[];
  graph: Graph;
  isDone: boolean;
  /** Anchor commit (for ↑↓ moves and scrolling). */
  selected: Commit | null;
  selectedOids: Set<string>;
  onSelect: (commit: Commit) => void;
  rowActions: RowActions;
  onLoadMore: () => void;
}

/** Row height for the density setting. */
function useCommitRowHeight(): number {
  const { settings } = useSettings();
  return (DENSITY_ROWS[settings.density] ?? DENSITY_ROWS.regular).commit;
}

/** List that renders only visible rows. Remeasures when row height (density) changes; loads the next page at the end. */
function useCommitRows(count: number, scroller: React.RefObject<HTMLDivElement | null>, onLoadMore: () => void) {
  const rowHeight = useCommitRowHeight();
  const rows = useVirtualizer({ count, getScrollElement: () => scroller.current, estimateSize: () => rowHeight, overscan: 16 });
  useEffect(() => { rows.measure(); }, [rows, rowHeight]);
  const items = rows.getVirtualItems();
  useLoadAtEnd(items.at(-1)?.index ?? 0, count, onLoadMore);
  return { rows, rowHeight, items };
}

export function CommitList({ commits, graph, isDone, selected, selectedOids, onSelect, rowActions, onLoadMore }: CommitListProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const { rows, rowHeight, items } = useCommitRows(commits.length, scroller, onLoadMore);
  useArrowKeys(commits, selected, onSelect, rows);
  useScrollToSelected(commits, selected, rows);
  const { isAway, onScroll } = useScrolledAway();
  if (isDone && commits.length === 0) return <div className="empty-state">No commits to show.</div>;
  const row = (item: (typeof items)[number]) => (
    <CommitRow key={item.key} commit={commits[item.index]} index={item.index} top={item.start} height={rowHeight}
      graph={graph} isSelected={selectedOids.has(commits[item.index].oid)} actions={rowActions} />
  );
  return (
    <div className="commitlist-wrap">
      <div className="commitlist" ref={scroller} tabIndex={0} onScroll={onScroll}>
        <div style={{ height: rows.getTotalSize(), position: "relative" }}>{items.map(row)}</div>
      </div>
      {isAway && <ToTop onClick={() => rows.scrollToOffset(0, { behavior: prefersReducedMotion() ? "auto" : "smooth" })} />}
    </div>
  );
}

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Whether the list has scrolled a bit from the top (show the back-to-top button). Attach to the list element's onScroll. */
function useScrolledAway() {
  const [isAway, setAway] = useState(false);
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => setAway(e.currentTarget.scrollTop > 240);
  return { isAway, onScroll };
}

function ToTop({ onClick }: { onClick: () => void }) {
  return (
    <button className="to-top" onClick={onClick} title="Back to the newest commit" aria-label="Back to the newest commit">
      <Icon name="top" size={16} />
    </button>
  );
}

function useLoadAtEnd(lastIndex: number, count: number, onLoadMore: () => void) {
  useEffect(() => {
    if (count > 0 && lastIndex >= count - 30) onLoadMore();
  }, [lastIndex, count, onLoadMore]);
}

/** Scrolls the selected commit into view when it changes (moving to a parent/child, etc.). */
function useScrollToSelected(commits: Commit[], selected: Commit | null, rows: Virtualizer<HTMLDivElement, Element>) {
  const oid = selected?.oid;
  useEffect(() => {
    const at = oid ? commits.findIndex((c) => c.oid === oid) : -1;
    if (at >= 0) rows.scrollToIndex(at, { align: "auto" });
  }, [oid]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** ↑↓ moves between commits (when the list has focus). */
function useArrowKeys(commits: Commit[], selected: Commit | null, onSelect: (c: Commit) => void,
  rows: Virtualizer<HTMLDivElement, Element>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(document.activeElement as HTMLElement | null)?.classList.contains("commitlist")) return;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const at = selected ? commits.findIndex((c) => c.oid === selected.oid) : -1;
      const next = Math.min(commits.length - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1)));
      if (commits[next]) onSelect(commits[next]);
      rows.scrollToIndex(next, { align: "auto" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commits, selected, onSelect, rows]);
}

interface CommitRowProps {
  commit: Commit;
  index: number;
  top: number;
  height: number;
  graph: Graph;
  isSelected: boolean;
  actions: RowActions;
}

function CommitRow({ commit, index, top, height, graph, isSelected, actions }: CommitRowProps) {
  const { checkoutHere } = useCommitCommands();
  const look = graphLookOf(useSettings().settings);
  const graphW = graphWidth(laneCount(graph.rows[index]), look.laneGap);
  const { data } = useRepo();
  const isHead = data.status?.head.oid === commit.oid;
  const lane = laneColor(look, graph.rows[index].color);
  return (
    <div className={["commit", isSelected && "commit--selected", isHead && "commit--head"].filter(Boolean).join(" ")}
      style={{ top, height, gridTemplateColumns: `${graphW}px minmax(0,1fr) 150px 124px 56px`, "--row-lane": lane } as React.CSSProperties}
      onClick={(e) => actions.click(commit, e)} onDoubleClick={() => void checkoutHere(commit)} onContextMenu={(e) => actions.menu(e, commit)}>
      <GraphCell row={graph.rows[index]} width={graphW} height={height} isHead={isHead} look={look} />
      <CommitSubject commit={commit} />
      <CommitAuthor commit={commit} size={Math.min(20, height - 8)} />
      <span className="commit__date">{formatDateTime(commit.authorTime)}</span>
      <span className="commit__oid">{shortenOid(commit.oid)}</span>
    </div>
  );
}

function CommitSubject({ commit }: { commit: Commit }) {
  return (
    <div className="commit__subject">
      {commit.refs.map((ref) => <RefChip key={`${ref.kind}:${ref.name}`} gitRef={ref} />)}
      <span className="commit__text">{commit.subject}</span>
    </div>
  );
}

function CommitAuthor({ commit, size }: { commit: Commit; size: number }) {
  return (
    <span className="commit__author">
      <Avatar name={commit.authorName} email={commit.authorEmail} oid={commit.oid} size={size} hasTooltip={false} />
      <span className="commit__author-name">{commit.authorName}</span>
    </span>
  );
}

type ChipKind = "head" | "detached" | "worktree" | "branch" | "remote" | "tag";

/** Local branches checked out in another worktree are marked as worktrees. */
function chipKind(ref: CommitRef, worktrees: Worktree[], root: string): ChipKind {
  if (ref.kind !== "branch") return ref.kind;
  return worktrees.some((w) => w.branch === ref.name && w.path !== root) ? "worktree" : "branch";
}

function ChipIcon({ kind, provider }: { kind: ChipKind; provider: Provider }) {
  // Filled logos look bigger at the same size, so one step smaller than line icons (12px).
  if (kind === "remote") return <ProviderIcon provider={provider} size={11} />;
  const icon: Record<Exclude<ChipKind, "remote">, IconName> = { head: "check", detached: "check", worktree: "worktree", branch: "branch", tag: "tag" };
  return <Icon name={icon[kind]} size={12} />;
}

/** Every chip is [icon slot | name]: current branch (check), HEAD checked out without a branch (check, warning color), worktree (stacked squares), local, remote (hosting logo), tag.
 *  Color follows the graph lane color the commit sits on (the row's --row-lane). Tags are neutral. */
function RefChip({ gitRef }: { gitRef: CommitRef }) {
  const { data, repo } = useRepo();
  const kind = chipKind(gitRef, data.worktrees, repo.root);
  const provider = kind === "remote" ? remoteInfo(gitRef.name.split("/")[0], data.remotes, data.accounts)?.provider ?? "git" : "git";
  return (
    <span className={`ref ref--${kind}`}>
      <span className="ref__logo"><ChipIcon kind={kind} provider={provider} /></span>
      <span className="ref__name">{gitRef.name}</span>
    </span>
  );
}
