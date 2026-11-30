// Content loading for the Files view. Picking another file swaps content once fully read (the previous file shows meanwhile; cleared if it takes long).
// When the file watcher reloads the repo (reloadKey), re-reads the working tree file:
// - same content (including what we just saved): left as is.
// - no unsaved edits: replaced with the new content (generation bumps, the editor is recreated).
// - unsaved edits: never overwritten; only flags "changed on disk".
import { useEffect, useRef, useState } from "react";
import { useRepo } from "@/context/RepoContext";
import { useSlowFlag } from "@/hooks/useDiff";
import { api, readAnyFile } from "@/lib/api";
import type { FileContent } from "@/lib/types";

export interface ShownFile {
  key: string;
  path: string;
  rev: string | null;
  content: FileContent;
  /** Bumped whenever content is reloaded from disk (recreates the editor). Unchanged when a save only changes the hash. */
  generation: number;
  /** package:… name for a file outside the repo (read-only). null for repo files. */
  label: string | null;
}

const keyOf = (path: string, rev: string | null) => `${rev ?? ""}\0${path}`;

function useFirstLoad(path: string | null, rev: string | null, setShown: (s: ShownFile) => void, setError: (e: { key: string; message: string } | null) => void) {
  const { repo } = useRepo();
  useEffect(() => {
    if (!path) return;
    let isStale = false;
    const key = keyOf(path, rev);
    void readAnyFile(repo.root, path, rev).then((res) => {
      if (isStale) return;
      if (res.success) setShown({ key, path, rev, content: res.data.content, label: res.data.label, generation: 0 });
      setError(res.success ? null : { key, message: res.error });
    });
    return () => { isStale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo.root, path, rev]);
}

function useDiskReload(shown: ShownFile | null, isDirty: boolean, setShown: (s: ShownFile) => void, setDiskChanged: (v: boolean) => void) {
  const { repo, reloadKey } = useRepo();
  const latest = useRef({ shown, isDirty });
  useEffect(() => { latest.current = { shown, isDirty }; });
  useEffect(() => {
    const cur = latest.current.shown;
    if (!cur || cur.rev || cur.label) return;
    let isStale = false;
    void api.readFile(repo.root, cur.path, null).then((res) => {
      const now = latest.current;
      if (isStale || !res.success || now.shown?.key !== cur.key || res.data.hash === now.shown.content.hash) return;
      if (now.isDirty) return setDiskChanged(true);
      setShown({ ...now.shown, content: res.data, generation: now.shown.generation + 1 });
    });
    return () => { isStale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);
}

/** Shown file and the "changed on disk" flag. Replacing with new content clears the flag. */
function useShownState() {
  const [shown, setShownNow] = useState<ShownFile | null>(null);
  const [isDiskChanged, setDiskChanged] = useState(false);
  const setShown = (s: ShownFile) => { setShownNow(s); setDiskChanged(false); };
  return { shown, setShown, setShownNow, isDiskChanged, setDiskChanged };
}

export function useFileContent(path: string | null, rev: string | null, isDirty: boolean) {
  const { shown, setShown, setShownNow, isDiskChanged, setDiskChanged } = useShownState();
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  useFirstLoad(path, rev, setShown, setError);
  useDiskReload(shown, isDirty, setShown, setDiskChanged);
  const key = path ? keyOf(path, rev) : "";
  const isSlow = useSlowFlag(!!path && shown?.key !== key && error?.key !== key);
  return {
    shown: isSlow || error?.key === key ? null : shown,
    error: error?.key === key ? error.message : null,
    isLoading: isSlow,
    isDiskChanged,
    /** After saving: updates only content (hash), keeps the editor. */
    replaceContent: (content: FileContent) => shown && setShownNow({ ...shown, content }),
    /** Reload from disk (discards edits). */
    reloadFromDisk: (content: FileContent) => shown && setShown({ ...shown, content, generation: shown.generation + 1 }),
    /** Only dismisses the "changed on disk" notice (keeps edits; saving asks again whether to overwrite). */
    dismissDiskChange: () => setDiskChanged(false),
  };
}
