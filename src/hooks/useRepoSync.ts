// Keeps the repo in sync with outside changes: file watcher, window focus, periodic fetch.
import { useEffect, useLayoutEffect, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { appApi } from "@/lib/apiApp";
import { write } from "@/lib/apiWrite";

function useLatest<T>(value: T) {
  const ref = useRef(value);
  useLayoutEffect(() => { ref.current = value; });
  return ref;
}

/** What the backend says to reload: the status (a working file or the index) or everything (refs, HEAD, config). */
type Scope = "status" | "all";

/** When files change (editor, terminal, agents), the backend sends "repo-changed". Ignored files and this app's own
 *  git calls send nothing. */
function useWatcher(root: string, onChange: (scope: Scope) => void) {
  const latest = useLatest(onChange);
  useEffect(() => {
    void appApi.watchRepo(root);
    const pending = listen<{ root: string; scope: Scope }>("repo-changed", (e) => {
      if (e.payload.root === root) latest.current(e.payload.scope);
    }).catch(() => null);
    return () => {
      void appApi.unwatchRepo();
      void pending.then((stop) => stop?.());
    };
  }, [root, latest]);
}

/** While the window is hidden (minimized, or covered), changes only pile up; it reloads once when shown again.
 *  A window that shows but isn't focused (on a second screen) keeps updating. */
function useHiddenDefer(reload: (scope: Scope) => void) {
  const pending = useRef<Scope | null>(null);
  const latest = useLatest(reload);
  useEffect(() => {
    const onShow = () => {
      const scope = pending.current;
      if (document.visibilityState !== "visible" || !scope) return;
      pending.current = null;
      latest.current(scope);
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [latest]);
  const run = (scope: Scope) => {
    if (document.visibilityState !== "hidden") return latest.current(scope);
    pending.current = pending.current === "all" ? "all" : scope;
  };
  return { run, clear: () => { pending.current = null; } };
}

function useWindowFocus(onFocus: () => void) {
  const latest = useLatest(onFocus);
  useEffect(() => {
    const handle = () => latest.current();
    window.addEventListener("focus", handle);
    return () => window.removeEventListener("focus", handle);
  }, [latest]);
}

/** Fetches silently. Failures (auth, network) aren't reported; waits for the next round. Reloads either way (a fetch
 *  that failed part way may have moved some refs, and the watcher leaves out this app's own git calls). */
function useAutoFetch(root: string, minutes: number, canFetch: () => boolean, onFetched: () => void) {
  const latest = useLatest({ canFetch, onFetched });
  useEffect(() => {
    if (minutes <= 0) return;
    const timer = window.setInterval(() => {
      if (!latest.current.canFetch()) return;
      void write.fetchRemotes(root).then(() => latest.current.onFetched());
    }, minutes * 60_000);
    return () => window.clearInterval(timer);
  }, [root, minutes, latest]);
}

export function useRepoSync() {
  const { repo, reloadAll, reloadStatus, busy, data } = useRepo();
  const { settings } = useSettings();
  // With submodules, a file changed inside one changes its row too, which only a full reload reads.
  const reload = (scope: Scope) => {
    if (!busy) void (scope === "status" && data.submodules.length === 0 ? reloadStatus() : reloadAll());
  };
  const deferred = useHiddenDefer(reload);
  useWatcher(repo.root, deferred.run);
  useWindowFocus(() => { deferred.clear(); reload("all"); });
  useAutoFetch(repo.root, settings.autoFetchMinutes, () => !busy && data.remotes.length > 0, () => deferred.run("all"));
}
