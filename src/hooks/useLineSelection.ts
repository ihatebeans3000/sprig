// Picking diff lines to stage, unstage or discard. Click a changed line, drag over lines, ⇧-click for a range,
// ⌘-click (Windows: Ctrl-click) to add or remove one. Clicking a context line clears. Resets when the diff reloads.
import { useEffect, useRef, useState } from "react";
import type { LinePick } from "@/lib/apiWrite";
import type { FileDiff } from "@/lib/types";

export interface LineAt {
  hunk: number;
  line: number;
}

const keyOf = (a: LineAt) => `${a.hunk}:${a.line}`;
const atOf = (key: string): LineAt => { const [hunk, line] = key.split(":").map(Number); return { hunk, line }; };

/** Changed lines (not context) in display order. */
function changedLines(diff: FileDiff | null): LineAt[] {
  return (diff?.hunks ?? []).flatMap((h, hunk) => h.lines.flatMap((l, line) => (l.kind === "context" ? [] : [{ hunk, line }])));
}

function rangeKeys(order: LineAt[], from: LineAt, to: LineAt): Set<string> {
  const keys = order.map(keyOf);
  const [a, b] = [keys.indexOf(keyOf(from)), keys.indexOf(keyOf(to))];
  return a < 0 || b < 0 ? new Set([keyOf(to)]) : new Set(keys.slice(Math.min(a, b), Math.max(a, b) + 1));
}

function toggled(keys: Set<string>, key: string): Set<string> {
  const next = new Set(keys);
  if (!next.delete(key)) next.add(key);
  return next;
}

/** In display order, as the backend wants them. */
export function picksOf(diff: FileDiff, keys: Set<string>): LinePick[] {
  return changedLines(diff).filter((at) => keys.has(keyOf(at))).map(({ hunk, line }) => {
    const h = diff.hunks[hunk];
    const l = h.lines[line];
    return { hunk, line, kind: l.kind === "add" ? "add" : "del", text: l.text, header: h.header };
  });
}

/** Selected lines as plain text with their +/- signs (for ⌘C). */
export function textOf(diff: FileDiff, keys: Set<string>): string {
  return picksOf(diff, keys).map((p) => `${p.kind === "add" ? "+" : "-"}${p.text}`).join("\n");
}

function useDragEnd(dragging: React.MutableRefObject<boolean>) {
  useEffect(() => {
    const up = () => { dragging.current = false; };
    window.addEventListener("mouseup", up);
    return () => window.removeEventListener("mouseup", up);
  }, [dragging]);
}

type Setter = React.Dispatch<React.SetStateAction<Set<string>>>;
type Refs = { anchor: React.MutableRefObject<LineAt | null>; dragging: React.MutableRefObject<boolean> };

/** Mouse down on a line: start a drag, extend (⇧), toggle (⌘/Ctrl), or clear on a context line. */
function pointerDown(order: LineAt[], setKeys: Setter, { anchor, dragging }: Refs) {
  return (at: LineAt, isChange: boolean, e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if (!isChange) { anchor.current = null; return setKeys(new Set()); }
    e.preventDefault();
    if (e.shiftKey && anchor.current) return setKeys(rangeKeys(order, anchor.current, at));
    anchor.current = at;
    if (e.metaKey || e.ctrlKey) return setKeys((k) => toggled(k, keyOf(at)));
    dragging.current = true;
    setKeys(new Set([keyOf(at)]));
  };
}

/** fileKey: which file the diff belongs to. The pick resets when the diff reloads or another file is shown. */
export function useLineSelection(diff: FileDiff | null, fileKey: string) {
  const [keys, setKeys] = useState<Set<string>>(new Set());
  const anchor = useRef<LineAt | null>(null);
  const dragging = useRef(false);
  useEffect(() => { setKeys(new Set()); anchor.current = null; }, [diff, fileKey]);
  useDragEnd(dragging);
  const order = changedLines(diff);
  const down = pointerDown(order, setKeys, { anchor, dragging });
  const enter = (at: LineAt, isChange: boolean) => { if (dragging.current && isChange && anchor.current) setKeys(rangeKeys(order, anchor.current, at)); };
  const clear = () => { anchor.current = null; setKeys(new Set()); };
  return { keys, count: keys.size, isSelected: (at: LineAt) => keys.has(keyOf(at)), down, enter, clear, atOf };
}

export type LineSelection = ReturnType<typeof useLineSelection>;
