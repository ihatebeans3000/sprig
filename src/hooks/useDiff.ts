// Diff loading and syntax colors. A new diff swaps in at once with colors ready; the previous diff stays meanwhile (no blank flash).
import { useEffect, useState } from "react";
import type { DiffState } from "@/components/DiffView";
import { useSettings } from "@/context/SettingsContext";
import { highlightDiff, type LineTokens } from "@/lib/highlight";
import type { Result } from "@/lib/result";
import { resolvePalette } from "@/lib/theme";
import type { ThemeKind } from "@/lib/themePresets";
import type { FileDiff } from "@/lib/types";

/** If it takes longer than this, drops the previous view and shows "loading". */
export const SLOW_MS = 220;
/** How long to wait for highlighting. Past it (e.g. loading a grammar for a first-used language), plain text shows first and colors come later. */
const PAINT_WAIT_MS = 120;

export interface Paint {
  kind: ThemeKind;
  isOn: boolean;
}

export function usePaint(): Paint {
  const { settings } = useSettings();
  return { kind: resolvePalette(settings).kind, isOn: settings.syntaxHighlight };
}

/** Tokens, not highlighted (null), or not done yet (undefined). */
function paintWithin(diff: FileDiff, paint: Paint): Promise<LineTokens[][] | null | undefined> {
  if (!paint.isOn) return Promise.resolve(null);
  const late = new Promise<undefined>((resolve) => window.setTimeout(() => resolve(undefined), PAINT_WAIT_MS));
  return Promise.race([highlightDiff(diff, paint.kind).catch(() => null), late]);
}

/** Loads a diff and, when possible, highlights it, returning state ready to render. */
export async function loadDiffState(load: () => Promise<Result<FileDiff>>, paint: Paint): Promise<DiffState> {
  const res = await load();
  if (!res.success) return { phase: "failed", error: res.error };
  const tokens = await paintWithin(res.data, paint);
  return { phase: "ready", diff: res.data, painted: tokens === undefined ? undefined : { kind: paint.kind, tokens } };
}

/** The shown diff and what loaded it (tag). Header and hunk buttons must render from tag to stay in sync with the diff. */
export interface ShownDiff<T> {
  state: DiffState;
  tag: T | null;
}

/** True once isBehind has stayed true for SLOW_MS. The timer doesn't restart if the awaited target keeps changing meanwhile (holding ↓). */
export function useSlowFlag(isBehind: boolean): boolean {
  const [isSlow, setSlow] = useState(false);
  useEffect(() => {
    if (!isBehind) return setSlow(false);
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => window.clearTimeout(timer);
  }, [isBehind]);
  return isBehind && isSlow;
}

/** Reloads whenever load changes. Keeps the previous diff until done and drops late responses.
 *  If the shown diff lags the selection (tag) for over SLOW_MS, shows "loading" and the current selection. */
export function useDiffLoader<T>(tag: T | null, load: (() => Promise<Result<FileDiff>>) | null, deps: unknown[]): ShownDiff<T> {
  const paint = usePaint();
  const [shown, setShown] = useState<ShownDiff<T>>({ state: { phase: "idle" }, tag: null });
  useEffect(() => {
    if (!load) return setShown({ state: { phase: "idle" }, tag: null });
    let isStale = false;
    void loadDiffState(load, paint).then((state) => !isStale && setShown({ state, tag }));
    return () => { isStale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  const isSlow = useSlowFlag(tag !== shown.tag);
  return isSlow ? { state: { phase: "loading" }, tag } : shown;
}
