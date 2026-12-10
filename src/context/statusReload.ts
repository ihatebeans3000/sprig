// Reading only the status, when the file watcher says a working file or the index changed (no refs moved).
// It never undoes a full reload: while one runs, or when the head turns out to have moved (a commit or switch made
// outside), it reloads everything instead.
import { useCallback, useLayoutEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import type { RepoData } from "@/context/RepoContext";
import { api } from "@/lib/api";
import type { Status } from "@/lib/types";

export interface LoaderState {
  root: string;
  data: RepoData;
  /** Bumped by each full reload and status guess; a status read that started earlier is dropped. */
  seq: MutableRefObject<number>;
  /** Full reloads in flight. */
  running: MutableRefObject<number>;
  setData: Dispatch<SetStateAction<RepoData>>;
  setKeys: Dispatch<SetStateAction<{ reloadKey: number; historyKey: number }>>;
  reloadAll: () => Promise<void>;
}

/** Branch, commit, upstream and ahead/behind: when any of these differ, refs moved too. */
const headOf = (s: Status | null) => JSON.stringify(s?.head ?? null);

export function useStatusReload({ root, data, seq, running, setData, setKeys, reloadAll }: LoaderState) {
  const shown = useRef(data);
  useLayoutEffect(() => { shown.current = data; });
  const statusSeq = useRef(0);
  return useCallback(async () => {
    if (running.current > 0) return reloadAll();
    const mine = seq.current, myRead = ++statusSeq.current;
    const res = await api.fetchStatus(root);
    if (mine !== seq.current || myRead !== statusSeq.current) return;
    if (!res.success || headOf(res.data) !== headOf(shown.current.status)) return reloadAll();
    setData((d) => ({ ...d, status: res.data }));
    setKeys((k) => ({ ...k, reloadKey: k.reloadKey + 1 }));
  }, [root, seq, running, setData, setKeys, reloadAll]);
}
