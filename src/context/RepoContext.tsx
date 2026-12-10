// Data for one open repo, plus state shared across screens (view, history target, busy indicator).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import type { Result } from "@/lib/result";
import type { FlowConfig } from "@/lib/flowTypes";
import { appApi } from "@/lib/apiApp";
import type { ToastAction } from "@/hooks/useToast";
import { confirmLeave } from "@/lib/unsavedGuard";
import { useStatusReload } from "@/context/statusReload";
import type { Account, Branch, HistoryTarget, Remote, RepoInfo, StashEntry, Status, Submodule, Tag, Worktree } from "@/lib/types";

export type View = "changes" | "history" | "files";

export interface RepoData {
  status: Status | null;
  branches: Branch[];
  tags: Tag[];
  stashes: StashEntry[];
  remotes: Remote[];
  worktrees: Worktree[];
  submodules: Submodule[];
  /** Git Flow's branch rules; null until it is set up here. */
  flow: FlowConfig | null;
  /** Used to tell a remote URL's hosting type (when the URL alone can't, e.g. self-hosted GitLab). */
  accounts: Account[];
}

const EMPTY: RepoData = { status: null, branches: [], tags: [], stashes: [], remotes: [], worktrees: [], submodules: [], flow: null, accounts: [] };

export interface RepoValue {
  repo: RepoInfo;
  data: RepoData;
  /** Bumped on every reload, whatever the reason (reloads diffs). */
  reloadKey: number;
  /** Bumped only when branches, tags or HEAD change (reloads history). */
  historyKey: number;
  reloadAll: (forceHistory?: boolean) => Promise<void>;
  /** Reads only the status (a working file or the index changed); reloads everything if the head moved. */
  reloadStatus: () => Promise<void>;
  /** Changes the shown status right away (a guess, e.g. a file moved to staged). The next reload replaces it. */
  patchStatus: (change: (status: Status) => Status) => void;
  busy: string | null;
  /** done: the completion toast, as text or with a button (e.g. Restore after a discard). */
  runTask: <T>(label: string, task: () => Promise<Result<T>>, done?: (data: T) => DoneMessage) => Promise<boolean>;
  view: View;
  setView: (view: View) => void;
  historyTarget: HistoryTarget;
  setHistoryTarget: (target: HistoryTarget) => void;
  /** title: what failed (e.g. "Pushing failed"); the text is git's message. */
  notifyError: (text: string, title?: string) => void;
  notifyDone: (text: string, action?: ToastAction) => void;
  /** Request to jump to and select this commit in history (sidebar, palette). label marks which sidebar row was clicked. */
  focus: { oid: string; label: string; seq: number } | null;
  requestFocus: (oid: string, label: string) => void;
  /** Switches to another repo (or worktree). */
  openRepo: (path: string) => void;
  pickRepo: () => void;
}

const RepoContext = createContext<RepoValue | null>(null);

async function loadRepoData(root: string): Promise<{ data: RepoData; error: string | null }> {
  const [st, br, tg, ss, rm, wt, sm, fl, ac] = await Promise.all([
    api.fetchStatus(root), api.fetchBranches(root), api.fetchTags(root), api.fetchStashes(root), api.fetchRemotes(root),
    api.fetchWorktrees(root), api.fetchSubmodules(root), api.fetchFlowConfig(root), appApi.fetchAccounts(),
  ]);
  const or = <T,>(r: Result<T[]>): T[] => (r.success ? r.data : []);
  const data: RepoData = {
    status: st.success ? st.data : null,
    branches: or(br), tags: or(tg), stashes: or(ss), remotes: or(rm), worktrees: or(wt), submodules: or(sm), flow: fl.success ? fl.data : null, accounts: or(ac),
  };
  return { data, error: st.success ? null : st.error };
}

function refsSignature(d: RepoData): string {
  const head = `${d.status?.head.oid ?? ""}@${d.status?.head.branch ?? ""}`;
  return [head, ...d.branches.map((b) => `${b.name}=${b.oid}`), ...d.tags.map((t) => `${t.name}=${t.oid}`), ...d.stashes.map((s) => s.oid)].join("|");
}

/** Shows a guessed status at once. A reload that started before the guess would bring back the old lists,
 *  so its result is dropped (seq moves on); the reload after the git command brings the real status. */
function usePatchStatus(seq: React.MutableRefObject<number>, setData: React.Dispatch<React.SetStateAction<RepoData>>) {
  return useCallback((change: (status: Status) => Status) => {
    seq.current++;
    setData((d) => (d.status ? { ...d, status: change(d.status) } : d));
  }, [seq, setData]);
}

/** Whether branches, tags, stashes or HEAD differ from the last load (remembers this one). */
function refsChanged(last: React.MutableRefObject<string>, d: RepoData): boolean {
  const refs = refsSignature(d);
  const isChanged = refs !== last.current;
  last.current = refs;
  return isChanged;
}

/** Runs a load, counted in `running` while it is in flight. */
async function counted<T>(running: React.MutableRefObject<number>, load: () => Promise<T>): Promise<T> {
  running.current++;
  try { return await load(); } finally { running.current--; }
}

/** Reloads all data. On overlapping calls only the last result is used. History isn't reloaded if refs are unchanged. */
function useRepoLoader(root: string, notifyError: (text: string) => void) {
  const [data, setData] = useState<RepoData>(EMPTY);
  const [keys, setKeys] = useState({ reloadKey: 0, historyKey: 0 });
  const seq = useRef(0);
  const running = useRef(0);
  const lastRefs = useRef("");
  const reloadAll = useCallback(async (forceHistory = false) => {
    const mine = ++seq.current;
    const res = await counted(running, () => loadRepoData(root));
    if (mine !== seq.current) return;
    const bumpHistory = refsChanged(lastRefs, res.data) || forceHistory;
    setData(res.data);
    setKeys((k) => ({ reloadKey: k.reloadKey + 1, historyKey: k.historyKey + (bumpHistory ? 1 : 0) }));
    if (res.error) notifyError(res.error);
  }, [root, notifyError]);
  useEffect(() => void reloadAll(), [reloadAll]);
  const reloadStatus = useStatusReload({ root, data, seq, running, setData, setKeys, reloadAll });
  return { data, ...keys, reloadAll, reloadStatus, patchStatus: usePatchStatus(seq, setData) };
}

/** One task at a time. When done, shows a toast and reloads everything. */
/** A completion toast: plain text, or text with a button. */
export type DoneMessage = string | { text: string; action?: ToastAction };

interface Notify {
  error: (text: string, title?: string) => void;
  done: (text: string, action?: ToastAction) => void;
  /** Takes down the error bar (a new action starts). */
  clearError: () => void;
}

function useTaskRunner(reloadAll: () => Promise<void>, notify: Notify) {
  const [busy, setBusy] = useState<string | null>(null);
  const { error: notifyError, done: notifyDone, clearError } = notify;
  const runTask = useCallback(async <T,>(label: string, task: () => Promise<Result<T>>, done?: (data: T) => DoneMessage) => {
    clearError();
    setBusy(label);
    const res = await task();
    setBusy(null);
    const message = res.success && done ? done(res.data) : "";
    if (typeof message === "string" ? message : message.text) notifyDone(typeof message === "string" ? message : message.text, typeof message === "string" ? undefined : message.action);
    if (!res.success) notifyError(res.error, `${label} failed`);
    await reloadAll();
    return res.success;
  }, [reloadAll, notifyError, notifyDone, clearError]);
  return { busy, runTask };
}

interface RepoProviderProps {
  repo: RepoInfo;
  initialScope: "current" | "all";
  notifyError: (text: string, title?: string) => void;
  notifyDone: (text: string, action?: ToastAction) => void;
  clearError: () => void;
  openRepo: (path: string) => void;
  pickRepo: () => void;
  children: ReactNode;
}

export function RepoProvider({ repo, initialScope, notifyError, notifyDone, clearError, openRepo, pickRepo, children }: RepoProviderProps) {
  const { data, reloadKey, historyKey, reloadAll, reloadStatus, patchStatus } = useRepoLoader(repo.root, notifyError);
  const notify = useMemo(() => ({ error: notifyError, done: notifyDone, clearError }), [notifyError, notifyDone, clearError]);
  const { busy, runTask } = useTaskRunner(reloadAll, notify);
  const [view, setViewNow] = useState<View>("history");
  /** Asks first if the file editor has unsaved edits. */
  const setView = useCallback((next: View) => {
    if (next !== view) void confirmLeave().then((ok) => ok && setViewNow(next));
  }, [view]);
  const [historyTarget, setHistoryTarget] = useState<HistoryTarget>({ all: initialScope === "all", rev: null, path: null });
  const [focus, setFocus] = useState<RepoValue["focus"]>(null);
  const requestFocus = useCallback((oid: string, label: string) => setFocus((f) => ({ oid, label, seq: (f?.seq ?? 0) + 1 })), []);
  const value: RepoValue = {
    repo, data, reloadKey, historyKey, reloadAll, reloadStatus, patchStatus, busy, runTask, view, setView, historyTarget, setHistoryTarget, notifyError, notifyDone,
    openRepo, pickRepo, focus, requestFocus,
  };
  return <RepoContext.Provider value={value}>{children}</RepoContext.Provider>;
}

export function useRepo(): RepoValue {
  const value = useContext(RepoContext);
  if (!value) throw new Error("useRepo needs RepoProvider");
  return value;
}
