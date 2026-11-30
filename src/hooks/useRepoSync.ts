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

/** When the working tree or .git changes (editor, terminal), the backend sends "repo-changed". */
function useWatcher(root: string, onChange: () => void) {
  const latest = useLatest(onChange);
  useEffect(() => {
    void appApi.watchRepo(root);
    const pending = listen("repo-changed", () => latest.current()).catch(() => null);
    return () => {
      void appApi.unwatchRepo();
      void pending.then((stop) => stop?.());
    };
  }, [root, latest]);
}

function useWindowFocus(onFocus: () => void) {
  const latest = useLatest(onFocus);
  useEffect(() => {
    const handle = () => latest.current();
    window.addEventListener("focus", handle);
    return () => window.removeEventListener("focus", handle);
  }, [latest]);
}

/** Fetches silently. Failures (auth, network) aren't reported; waits for the next round. */
function useAutoFetch(root: string, minutes: number, canFetch: () => boolean, onFetched: () => void) {
  const latest = useLatest({ canFetch, onFetched });
  useEffect(() => {
    if (minutes <= 0) return;
    const timer = window.setInterval(() => {
      if (!latest.current.canFetch()) return;
      void write.fetchRemotes(root).then((res) => res.success && latest.current.onFetched());
    }, minutes * 60_000);
    return () => window.clearInterval(timer);
  }, [root, minutes, latest]);
}

export function useRepoSync() {
  const { repo, reloadAll, busy, data } = useRepo();
  const { settings } = useSettings();
  const refresh = () => { if (!busy) void reloadAll(); };
  useWatcher(repo.root, refresh);
  useWindowFocus(refresh);
  useAutoFetch(repo.root, settings.autoFetchMinutes, () => !busy && data.remotes.length > 0, refresh);
}
