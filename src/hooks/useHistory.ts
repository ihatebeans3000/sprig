import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { Commit, HistoryTarget } from "@/lib/types";

const PAGE_SIZE = 300;

/**
 * Loads one page starting at from and appends it. Drops results of earlier requests if the target changed.
 * shownFor: the target the commits are for. Until the new target's first page arrives, the old target's commits stay.
 */
function usePageLoader(root: string, target: HistoryTarget, hidden: string[], topo: boolean, onError: (text: string) => void) {
  const [commits, setCommits] = useState<Commit[]>([]);
  const [isDone, setDone] = useState(false);
  const [shownFor, setShownFor] = useState<HistoryTarget | null>(null);
  const loading = useRef(false);
  const generation = useRef(0);
  const loadPage = useCallback(async (from: number) => {
    if (loading.current && from > 0) return;
    const mine = from === 0 ? ++generation.current : generation.current;
    loading.current = true;
    const res = await api.fetchLog(root, from, PAGE_SIZE, target, hidden, topo);
    loading.current = false;
    if (mine !== generation.current) return;
    if (!res.success) return onError(res.error);
    setCommits((prev) => (from === 0 ? res.data : [...prev, ...res.data]));
    setDone(res.data.length < PAGE_SIZE);
    setShownFor(target);
  }, [root, target, hidden, topo, onError]);
  return { commits, isDone, loadPage, isForTarget: shownFor === target };
}

/** Commit history. Reloads from the start when repo, target, hidden branches, order or reloadKey change. */
export function useHistory(root: string, target: HistoryTarget, reloadKey: number, onError: (text: string) => void, hidden: string[] = [], topo = false) {
  const hiddenKey = hidden.join("\n");
  const stableHidden = useMemo(() => (hiddenKey ? hiddenKey.split("\n") : []), [hiddenKey]);
  const { commits, isDone, loadPage, isForTarget } = usePageLoader(root, target, stableHidden, topo, onError);
  useEffect(() => {
    void loadPage(0);
  }, [loadPage, reloadKey]);
  const loadNextPage = useCallback(() => {
    if (!isDone) void loadPage(commits.length);
  }, [isDone, loadPage, commits.length]);
  /** isForTarget: false while the commits shown are still the previous target's. */
  return { commits, isDone, loadNextPage, isForTarget };
}
