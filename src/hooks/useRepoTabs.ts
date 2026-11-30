// Open repo tabs. A tab is a repo root; order is fixed by opening order and saved to settings.
// The recent list reorders on every open, so it isn't used for tab order. Only the first time (no tabs in settings) are tabs filled from recent repos.
// Closing a tab leaves the recent list alone. Switching tabs reopens that repo (tabs don't keep per-tab screen state).
import { useCallback, useEffect, useRef, useState } from "react";
import { useSettings } from "@/context/SettingsContext";
import { api } from "@/lib/api";
import { matchTabNumber } from "@/lib/shortcuts";
import { confirmLeave } from "@/lib/unsavedGuard";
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

/** Opens a repo. Rapid repeated clicks open only the last one. pending is the path being opened (its tab shows as active right away). */
function useOpener(store: TabStore, showError: (text: string) => void) {
  const [repo, setRepo] = useState<RepoInfo | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const seq = useRef(0);
  const open = useCallback(async (path: string) => {
    if (!(await confirmLeave())) return;
    const mine = ++seq.current;
    setPending(path);
    const res = await api.openRepo(path);
    if (mine !== seq.current) return;
    setPending(null);
    if (!res.success) return showError(res.error);
    setRepo(res.data);
    if (!store.current.current.includes(res.data.root)) store.update([...store.current.current, res.data.root]);
  }, [store, showError]);
  const close = useCallback(() => { seq.current++; setPending(null); setRepo(null); }, []);
  return { repo, pending, open, close };
}

type Opener = ReturnType<typeof useOpener>;

/** Startup: once, after settings load. If tabs were never set, fills them from recent repos, then opens the most recently opened tab. */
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
      const first = recent.find((p) => tabs.includes(p)) ?? tabs[0];
      if (first) await open(first);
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

export function useRepoTabs(showError: (text: string) => void) {
  const store = useTabStore();
  const opener = useOpener(store, showError);
  const isBooting = useStartup(store, opener.open);
  const { active, close, cycle } = useTabActions(store, opener);
  useCtrlTab(cycle);
  useNumberTabs((index) => {
    const target = store.current.current[index];
    if (target && target !== active) void opener.open(target);
  });
  const pick = async () => {
    const res = await api.pickFolder();
    if (!res.success) return showError(res.error);
    if (typeof res.data === "string") await opener.open(res.data);
  };
  return { repo: opener.repo, tabs: store.tabs, active, isBusy: isBooting || opener.pending !== null, open: opener.open, pick, close, cycle };
}

export type RepoTabs = ReturnType<typeof useRepoTabs>;
