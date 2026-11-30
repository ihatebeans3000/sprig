// Which changed files are selected. One file is the "current" one (its diff is shown); more can be added with
// ⇧-click (a range in the same group), ⌘-click (Windows: Ctrl-click) to add or remove one, and ⌘A for the whole group.
// Actions on the selection apply to the selected files in the current file's group.
import { useCallback, useEffect, useState } from "react";
import { changeRows, groupOf, rowKey, rowsBetween, selectionOf, type RowGroup } from "@/lib/changeRows";
import type { FileSelection, Status } from "@/lib/types";

interface Picked {
  current: FileSelection | null;
  /** The fixed end of a ⇧ range. */
  anchor: FileSelection | null;
  all: FileSelection[];
}

const EMPTY: Picked = { current: null, anchor: null, all: [] };

export interface ClickMods {
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
}

/** New selection after clicking `sel` with these modifier keys. */
function clicked(p: Picked, sel: FileSelection, mods: ClickMods, status: Status): Picked {
  const sameGroup = !!p.current && groupOf(p.current.source) === groupOf(sel.source);
  if (mods.shiftKey && p.anchor && sameGroup) return { ...p, current: sel, all: rowsBetween(p.anchor, sel, status) };
  if ((mods.metaKey || mods.ctrlKey) && sameGroup) {
    const has = p.all.some((s) => rowKey(s) === rowKey(sel));
    const all = has ? p.all.filter((s) => rowKey(s) !== rowKey(sel)) : [...p.all, sel];
    return { current: has ? all[all.length - 1] ?? null : sel, anchor: sel, all };
  }
  return { current: sel, anchor: sel, all: [sel] };
}

/** Drops files that left their list (committed, reverted elsewhere) so no stale diff or action remains. */
function useDropVanished(status: Status | null, setPicked: (f: (p: Picked) => Picked) => void) {
  useEffect(() => {
    if (!status) return;
    const alive = new Set([...status.staged.map((f) => rowKey({ source: "staged", file: f })),
      ...[...status.unstaged, ...status.conflicted].flatMap((f) => [rowKey({ source: "unstaged", file: f }), rowKey({ source: "untracked", file: f })])]);
    setPicked((p) => {
      const all = p.all.filter((s) => alive.has(rowKey(s)));
      if (all.length === p.all.length) return p;
      const current = p.current && alive.has(rowKey(p.current)) ? p.current : all[all.length - 1] ?? null;
      return { current, anchor: current, all };
    });
  }, [status, setPicked]);
}

export function useChangeSelection(status: Status | null) {
  const [picked, setPicked] = useState<Picked>(EMPTY);
  useDropVanished(status, setPicked);
  const keys = new Set(picked.all.map(rowKey));
  const set = useCallback((sel: FileSelection | null) => setPicked(sel ? { current: sel, anchor: sel, all: [sel] } : EMPTY), []);
  const click = (sel: FileSelection, mods: ClickMods) => { if (status) setPicked((p) => clicked(p, sel, mods, status)); };
  const selectAll = (group: RowGroup) => {
    const all = changeRows(group).map((r) => (status ? selectionOf(r, status) : null)).filter((s): s is FileSelection => !!s);
    if (all.length) setPicked((p) => ({ current: p.current && groupOf(p.current.source) === group ? p.current : all[0], anchor: all[0], all }));
  };
  /** Selected files of the current file's group, in list order. */
  const inGroup = () => (picked.current ? changeRows(groupOf(picked.current.source)) : []).map((r) => (status ? selectionOf(r, status) : null))
    .filter((s): s is FileSelection => !!s && keys.has(rowKey(s)));
  return { current: picked.current, count: picked.all.length, isSelected: (s: FileSelection) => keys.has(rowKey(s)), set, click, selectAll, inGroup };
}

export type ChangeSelection = ReturnType<typeof useChangeSelection>;
