// Open repo tabs. A tab is a repo root; order is fixed by opening order and saved to settings.
// The recent list reorders on every open, so it isn't used for tab order. Only the first time (no tabs in settings) are tabs filled from recent repos.
// Closing a tab leaves the recent list alone. Switching tabs reopens that repo (tabs don't keep per-tab screen state).
import { useCallback, useEffect, useRef, useState } from "react";
import { useSettings } from "@/context/SettingsContext";
import { api } from "@/lib/api";
import { matchTabNumber } from "@/lib/shortcuts";
import { confirmLeave } from "@/lib/unsavedGuard";
import { useAskAboutMissing, useMissingRepos } from "@/hooks/useRepoList";
import { useDialogs } from "@/context/DialogContext";
import { splitPath } from "@/lib/format";
import type { RepoInfo } from "@/lib/types";

/** Max recent repos taken on the first fill. */
const SEED_COUNT = 6;

/** Tab list. Saved to settings on every change (other settings untouched). */
function useTabStore() {
  const { settings, patchSettings, isLoaded } = useSettings();
  const current = useRef<string[]>([]);
  const [tabs, setTabs] = useState<string[]>([]);
  const update = useCallback((next: string[], persist = true) => {
    current.current = next;
    setTabs(next);
    if (persist) void patchSettings({ repoTabs: next });
  }, [patchSettings]);
  return { tabs, current, update, saved: settings.repoTabs, isLoaded };
}

type TabStore = ReturnType<typeof useTabStore>;

/** On a failed open: a repository whose folder is gone gets onMissing ("skip" at startup, so the next tab opens instead), anything else the error. */
/** A folder that didn't open. A known repository that's gone gets the remove-or-locate question ("ask") or stays
 *  quietly dimmed ("skip"); a folder just picked always shows git's reason ("report"), since it plainly exists. */
async function reportFailure(path: string, error: string, onMissing: ((path: string) => void) | "skip" | "report", showError: (text: string) => void) {
  if (onMissing === "report") return showError(error);
  const gone = await api.missingRepos([path]);
  if (!(gone.success && gone.data.includes(path))) showError(error);
  else if (onMissing !== "skip") onMissing(path);
}

/**
 * Opens a repo; resolves to its root, or null. Rapid repeated clicks open only the last one. pending is the path being
 * opened (its tab shows as active right away).
 */
function useOpener(store: TabStore, showError: (text: string) => void, onMissing: (path: string) => void) {
  const [repo, setRepo] = useState<RepoInfo | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const seq = useRef(0);
  const open = useCallback(async (path: string, ifMissing: "ask" | "skip" | "report" = "ask"): Promise<string | null> => {
    if (!(await confirmLeave())) return null;
    const mine = ++seq.current;
    setPending(path);
    const res = await api.openRepo(path);
    if (mine !== seq.current) return null;
    setPending(null);
    if (!res.success) return reportFailure(path, res.error, ifMissing === "ask" ? onMissing : ifMissing, showError).then(() => null);
    setRepo(res.data);
    if (!store.current.current.includes(res.data.root)) store.update([...store.current.current, res.data.root]);
    return res.data.root;
  }, [store, showError, onMissing]);
  const close = useCallback(() => { seq.current++; setPending(null); setRepo(null); }, []);
  return { repo, pending, open, close };
}

type Opener = ReturnType<typeof useOpener>;

/**
 * Startup: once, after settings load. If tabs were never set, fills them from recent repos, then opens the most recently
 * opened tab; if its folder is gone, the next one (gone tabs stay, dimmed, until removed).
 */
function useStartup(store: TabStore, open: Opener["open"]) {
  const [isBooting, setBooting] = useState(true);
  const started = useRef(false);
  useEffect(() => {
    if (!store.isLoaded || started.current) return;
    started.current = true;
    void api.fetchRecentRepos().then(async (res) => {
      const recent = res.success ? res.data : [];
      const tabs = store.saved ?? recent.slice(0, SEED_COUNT);
      store.update(tabs, store.saved === null);
      const order = [...new Set([...recent.filter((p) => tabs.includes(p)), ...tabs])];
      for (const path of order) if (await open(path, "skip")) break;
      setBooting(false);
    });
  }, [store, open]);
  return isBooting;
}

/** Tab to open in place of a closed active tab: right neighbor, else left neighbor. */
function neighborOf(before: string[], at: number, closing: Set<string>): string | null {
  const right = before.slice(at + 1).find((t) => !closing.has(t));
  const left = before.slice(0, Math.max(0, at)).reverse().find((t) => !closing.has(t));
  return right ?? left ?? null;
}

function useTabActions(store: TabStore, opener: Opener) {
  const active = opener.pending ?? opener.repo?.root ?? null;
  const close = async (closing: string[]) => {
    if (active && closing.includes(active) && !(await confirmLeave())) return;
    const before = store.current.current;
    const shut = new Set(closing);
    store.update(before.filter((t) => !shut.has(t)));
    if (!active || !shut.has(active)) return;
    const next = neighborOf(before, before.indexOf(active), shut);
    if (next) void opener.open(next);
    else opener.close();
  };
  const cycle = (step: number) => {
    const tabs = store.current.current;
    if (tabs.length < 2) return;
    const at = active ? tabs.indexOf(active) : -1;
    void opener.open(tabs[(at + step + tabs.length) % tabs.length]);
  };
  return { active, close, cycle };
}

/** ⌃Tab / ⌃⇧Tab for next/previous tab (all OSes). */
function useCtrlTab(cycle: (step: number) => void) {
  const latest = useRef(cycle);
  useEffect(() => { latest.current = cycle; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.metaKey || e.altKey || e.key !== "Tab") return;
      e.preventDefault();
      latest.current(e.shiftKey ? -1 : 1);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
}

/** ⌃1–⌃9 (Windows: Alt+1–9) opens the tab at that position. */
function useNumberTabs(goTo: (index: number) => void) {
  const latest = useRef(goTo);
  useEffect(() => { latest.current = goTo; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const index = matchTabNumber(e);
      if (index === null) return;
      e.preventDefault();
      latest.current(index);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
}

/** Removing a repository from Sprig (its tab and its place in the recent list; files stay) and locating a gone one. */
function useListActions(store: TabStore, opener: Opener, close: (paths: string[]) => Promise<void>) {
  const { missing, recheck } = useMissingRepos(store.tabs);
  /** Bumps when a repository leaves the list, so lists outside the tabs (the welcome screen) reload. */
  const [listVersion, setListVersion] = useState(0);
  const bump = () => setListVersion((v) => v + 1);
  const remove = async (path: string) => {
    await close([path]);
    await api.forgetRepo(path);
    recheck();
    bump();
  };
  return { missing, remove, removeAsking: useRemoveAsking(remove), locate: useLocate(store, opener, bump), listVersion };
}

function useRemoveAsking(remove: (path: string) => Promise<void>) {
  const { confirm } = useDialogs();
  return async (path: string) => {
    const ok = await confirm({ title: `Remove ${splitPath(path).name} from Sprig?`, confirmLabel: "Remove",
      message: `Its tab closes and it leaves the recent list. ${path} stays as it is on disk.` });
    if (ok) await remove(path);
  };
}

/** Opens the folder picked for a gone repository and puts it in the gone one's tab. */
function useLocate(store: TabStore, opener: Opener, onChanged: () => void) {
  return async (path: string) => {
    const picked = await api.pickFolder();
    const root = picked.success && typeof picked.data === "string" ? await opener.open(picked.data, "report") : null;
    if (!root) return;
    store.update(store.current.current.filter((t) => t !== root).map((t) => (t === path ? root : t)));
    await api.forgetRepo(path);
    onChanged();
  };
}

/** What a click on a gone repository does: asks, then removes it or locates it. */
function useMissingHandler(ref: React.MutableRefObject<(path: string) => void>, list: ReturnType<typeof useListActions>) {
  const ask = useAskAboutMissing();
  ref.current = (path) => void ask(path).then((how) => (how === "remove" ? list.remove(path) : how === "locate" ? list.locate(path) : undefined));
}

export function useRepoTabs(showError: (text: string) => void) {
  const store = useTabStore();
  const onMissing = useRef<(path: string) => void>(() => undefined);
  const opener = useOpener(store, showError, useCallback((p: string) => onMissing.current(p), []));
  const isBooting = useStartup(store, opener.open);
  const { active, close, cycle } = useTabActions(store, opener);
  const list = useListActions(store, opener, close);
  useMissingHandler(onMissing, list);
  useTabKeys(store, opener, active, cycle);
  const pick = async () => {
    const res = await api.pickFolder();
    if (!res.success) return showError(res.error);
    if (typeof res.data === "string") await opener.open(res.data, "report");
  };
  return { repo: opener.repo, tabs: store.tabs, active, isBusy: isBooting || opener.pending !== null, open: opener.open, pick, close, cycle, move: moveTab(store), ...list };
}

/** Puts a tab at another position (dragging it, or Move left / Move right). */
function moveTab(store: TabStore) {
  return (path: string, to: number) => {
    const rest = store.current.current.filter((t) => t !== path);
    rest.splice(Math.max(0, Math.min(to, rest.length)), 0, path);
    store.update(rest);
  };
}

function useTabKeys(store: TabStore, opener: Opener, active: string | null, cycle: (step: number) => void) {
  useCtrlTab(cycle);
  useNumberTabs((index) => {
    const target = store.current.current[index];
    if (target && target !== active) void opener.open(target);
  });
}

export type RepoTabs = ReturnType<typeof useRepoTabs>;
