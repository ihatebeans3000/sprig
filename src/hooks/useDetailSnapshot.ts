// Prepares everything commit detail (single or multiple) shows — info, changed files, first file's diff, syntax colors — then swaps it in at once.
// The previous view stays up meanwhile, so in-between states (empty list, empty diff, uncolored diff) never render.
// If the view lags the selection for over SLOW_MS, shows "loading" and the selected commit's header (big commits, holding ↓).
import { useEffect, useRef, useState } from "react";
import type { DiffState } from "@/components/DiffView";
import type { ImageSides } from "@/lib/images";
import { loadDiffState, usePaint, useSlowFlag, type Paint } from "@/hooks/useDiff";
import type { Result } from "@/lib/result";
import type { FileChange, FileDiff } from "@/lib/types";

export interface DetailSource<M> {
  /** Reloads when this changes (repo, commit, diff settings). */
  key: string;
  loadMeta: () => Promise<{ meta: M; files: FileChange[] }>;
  loadDiff: (file: FileChange) => Promise<Result<FileDiff>>;
  /** For image files: which versions to show as pictures. */
  imageSides: (file: FileChange, diff: FileDiff) => ImageSides;
}

export interface DetailSnapshot<M> {
  key: string;
  meta: M;
  files: FileChange[];
  picked: FileChange | null;
  diff: DiffState;
  loadDiff: (file: FileChange) => Promise<Result<FileDiff>>;
  imageSides: (file: FileChange, diff: FileDiff) => ImageSides;
}

type SetSnap<M> = React.Dispatch<React.SetStateAction<DetailSnapshot<M> | null>>;

async function buildSnapshot<M>(source: DetailSource<M>, paint: Paint): Promise<DetailSnapshot<M>> {
  const { meta, files } = await source.loadMeta();
  const picked = files[0] ?? null;
  const diff: DiffState = picked ? await loadDiffState(() => source.loadDiff(picked), paint) : { phase: "idle" };
  return { key: source.key, meta, files, picked, diff, loadDiff: source.loadDiff, imageSides: source.imageSides };
}

function useSnapshotLoad<M>(source: DetailSource<M>, paint: Paint) {
  const [snap, setSnap] = useState<DetailSnapshot<M> | null>(null);
  useEffect(() => {
    let isStale = false;
    void buildSnapshot(source, paint).then((next) => !isStale && setSnap(next));
    return () => { isStale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source.key]);
  const isSlow = useSlowFlag(snap?.key !== source.key);
  return { snap, setSnap, isSlow };
}

/** Picking another file in the same commit: the list selection moves at once, the diff swaps in when ready. */
function usePick<M>(snap: DetailSnapshot<M> | null, setSnap: SetSnap<M>, paint: Paint) {
  const [pending, setPending] = useState<FileChange | null>(null);
  const seq = useRef(0);
  useEffect(() => { seq.current++; setPending(null); }, [snap?.key]);
  const pick = (file: FileChange) => {
    if (!snap) return;
    const [mine, base] = [++seq.current, snap];
    setPending(file);
    void loadDiffState(() => base.loadDiff(file), paint).then((diff) => {
      if (mine !== seq.current) return;
      setPending(null);
      setSnap((s) => (s?.key === base.key ? { ...s, picked: file, diff } : s));
    });
  };
  return { pending, pick, isSlow: useSlowFlag(pending !== null) };
}

/** snap: view to show (null = nothing yet or a long wait), pickedInList: row picked in the file list. */
export function useDetailSnapshot<M>(source: DetailSource<M>) {
  const paint = usePaint();
  const loaded = useSnapshotLoad(source, paint);
  const { pending, pick, isSlow } = usePick(loaded.snap, loaded.setSnap, paint);
  const snap = loaded.isSlow ? null : loaded.snap;
  const shown = snap && isSlow && pending ? { ...snap, picked: pending, diff: { phase: "loading" } as DiffState } : snap;
  return { snap: shown, pick, pickedInList: pending ?? snap?.picked ?? null };
}
