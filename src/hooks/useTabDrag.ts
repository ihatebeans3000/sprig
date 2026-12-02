// Dragging repository tabs to reorder them, like a browser's tabs: the tab follows the pointer, the ones it passes
// step aside, and letting go puts it there. Pointer events rather than HTML drag and drop (the window takes file drops).
import { useEffect, useRef, useState } from "react";

/** Pixels the pointer moves before a press becomes a drag (so a click stays a click). */
const THRESHOLD = 4;

export interface TabDrag {
  path: string;
  from: number;
  to: number;
  dx: number;
  /** The tabs' boxes when the drag started, in tab order. */
  lefts: number[];
  widths: number[];
  /** How far a passed tab moves to make room: the dragged tab's width plus the gap. */
  step: number;
}

/** Where the dragged tab lands: after every other tab whose middle is left of its middle. */
function targetOf(d: TabDrag): number {
  const mid = d.lefts[d.from] + d.widths[d.from] / 2 + d.dx;
  return d.lefts.filter((left, i) => i !== d.from && left + d.widths[i] / 2 < mid).length;
}

/** The pointer's offset, kept so the tab stays within the first and last tab's span. */
function clampDx(d: TabDrag, dx: number): number {
  const last = d.lefts.length - 1;
  const min = d.lefts[0] - d.lefts[d.from];
  const max = d.lefts[last] + d.widths[last] - d.widths[d.from] - d.lefts[d.from];
  return Math.min(max, Math.max(min, dx));
}

/** How far tab i is moved while one is dragged: the dragged one with the pointer, the ones it passed by a step. */
export function shiftOf(d: TabDrag | null, i: number): number {
  if (!d) return 0;
  if (i === d.from) return d.dx;
  if (d.from < i && i <= d.to) return -d.step;
  if (d.to <= i && i < d.from) return d.step;
  return 0;
}

function startOf(e: React.PointerEvent<HTMLElement>, paths: string[], path: string): TabDrag | null {
  const tabs = [...(e.currentTarget.parentElement?.querySelectorAll<HTMLElement>(".repo-tab") ?? [])];
  const rects = tabs.map((t) => t.getBoundingClientRect());
  const from = paths.indexOf(path);
  if (from < 0 || rects.length !== paths.length) return null;
  const gap = rects.length > 1 ? rects[1].left - rects[0].right : 0;
  return { path, from, to: from, dx: 0, lefts: rects.map((r) => r.left), widths: rects.map((r) => r.width), step: rects[from].width + gap };
}

/** Window-wide move and release while a tab is pressed. */
function useDragListeners(press: React.MutableRefObject<{ x: number; drag: TabDrag } | null>, setDrag: (d: TabDrag | null) => void,
  finish: (d: TabDrag) => void) {
  useEffect(() => {
    let current: TabDrag | null = null;
    const move = (e: PointerEvent) => {
      const p = press.current;
      if (!p || (!current && Math.abs(e.clientX - p.x) < THRESHOLD)) return;
      const next = { ...p.drag, dx: clampDx(p.drag, e.clientX - p.x) };
      current = { ...next, to: targetOf(next) };
      setDrag(current);
    };
    const up = () => {
      if (current) finish(current);
      press.current = null;
      current = null;
      setDrag(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
  }, [press, setDrag, finish]);
}

export function useTabDrag(paths: string[], onMove: (path: string, to: number) => void) {
  const [drag, setDrag] = useState<TabDrag | null>(null);
  const press = useRef<{ x: number; drag: TabDrag } | null>(null);
  const justDragged = useRef(false);
  const latestMove = useRef(onMove);
  useEffect(() => { latestMove.current = onMove; });
  const finish = useRef((d: TabDrag) => {
    if (d.to !== d.from) latestMove.current(d.path, d.to);
    // The click that follows the release isn't a click on the tab.
    justDragged.current = true;
    window.setTimeout(() => { justDragged.current = false; }, 0);
  }).current;
  useDragListeners(press, setDrag, finish);
  const onPointerDown = (e: React.PointerEvent<HTMLElement>, path: string) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    const start = startOf(e, paths, path);
    press.current = start && { x: e.clientX, drag: start };
  };
  return { drag, onPointerDown, wasDrag: () => justDragged.current };
}
