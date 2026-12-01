// Commit filter for history (⌘F). Unlike the ⌘T search and ⌘⇧F Find in Files, keeps only matching commits in the history list on screen.
// Commits whose message, author, email, hash or branch/tag names contain every typed word. While filtering, reads more pages (up to MAX_SCAN)
// to search wider, and hides the graph (lines lose meaning with the commits in between missing). Esc or × closes.
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { useCommandHandlers } from "@/context/ShortcutContext";
import type { Graph } from "@/lib/graph";
import type { Commit } from "@/lib/types";

const MAX_SCAN = 5000;

function matches(c: Commit, words: string[]): boolean {
  const hay = `${c.subject}\n${c.authorName}\n${c.authorEmail}\n${c.oid}\n${c.refs.map((r) => r.name).join(" ")}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** Dots-only graph (while filtering). */
const flatGraph = (n: number): Graph => ({ rows: Array.from({ length: n }, () => ({ col: 0, color: 0, isMerge: false, segments: [] })), width: 1 });

/** Waits briefly (0.2 s) while typing before filtering (so thousands aren't refiltered on every keystroke). */
function useSettled(value: string, ms: number): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

export function useCommitFilter(commits: Commit[], graph: Graph, isDone: boolean, loadNextPage: () => void) {
  const [query, setQuery] = useState<string | null>(null);
  const [focusSeq, setFocusSeq] = useState(0);
  const settled = useSettled(query ?? "", 200);
  const words = useMemo(() => (query === null ? "" : settled).toLowerCase().split(/\s+/).filter(Boolean), [query, settled]);
  const filtered = useMemo(() => (words.length ? commits.filter((c) => matches(c, words)) : commits), [commits, words]);
  const isScanning = words.length > 0 && !isDone && commits.length < MAX_SCAN;
  useEffect(() => { if (isScanning) loadNextPage(); }, [isScanning, commits.length, loadNextPage]);
  const open = () => { setQuery((q) => q ?? ""); setFocusSeq((n) => n + 1); };
  useCommandHandlers({ find_in_file: open });
  return {
    query, setQuery, focusSeq, isScanning, total: commits.length,
    commits: filtered, graph: words.length ? flatGraph(filtered.length) : graph, isFiltering: words.length > 0,
    open,
    close: () => setQuery(null),
  };
}

export type CommitFilterState = ReturnType<typeof useCommitFilter>;

export function CommitFilterBar({ filter }: { filter: CommitFilterState }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); input.current?.select(); }, [filter.focusSeq]);
  if (filter.query === null) return null;
  const count = filter.isFiltering ? `${filter.commits.length}${filter.isScanning ? "…" : ""} / ${filter.total}` : "";
  return (
    <div className="cfilter">
      <Icon name="search" size={13} />
      <input ref={input} className="cfilter__input" value={filter.query} placeholder="Filter commits: message, author, hash, branch" spellCheck={false}
        onChange={(e) => filter.setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && filter.close()} aria-label="Filter commits" />
      <span className="cfilter__count" title={filter.isFiltering ? `${filter.commits.length} matching of ${filter.total} commits read so far` : undefined}>{count}</span>
      <button className="chip__x" onClick={filter.close} aria-label="Stop filtering" title="Stop filtering (Esc)"><Icon name="close" size={12} /></button>
    </div>
  );
}
