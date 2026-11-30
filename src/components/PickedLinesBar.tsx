// Floating actions for the picked diff lines, sitting on the top-right corner of the picked block: the bar's bottom is
// 4px above the first picked row. It follows scrolling and stays inside the visible diff when the pick scrolls away.
import { useLayoutEffect, useRef, useState } from "react";
import { DELETE_KEYS } from "@/lib/shortcuts";

export interface PickedLinesActions {
  stage: () => void;
  unstage: () => void;
  discard: () => void;
}

interface Props {
  mode: "unstaged" | "staged";
  count: number;
  /** Changes whenever the pick changes, so the bar moves with it. */
  pickKey: string;
  act: PickedLinesActions;
}

const GAP = 6;
/** Space between the bar's bottom and the first picked row. */
const LIFT = 4;

/** Top offset (inside .diff) for the bar: just above the first picked row, clamped to the visible body. */
function placeBar(bar: HTMLElement): number | null {
  const diff = bar.closest(".diff");
  const body = diff?.querySelector(".diff__body");
  const first = body?.querySelector(".line--picked");
  if (!diff || !body || !first) return null;
  const area = body.getBoundingClientRect();
  const row = first.getBoundingClientRect();
  const h = bar.offsetHeight;
  const top = row.top - LIFT - h;
  return Math.min(Math.max(top, area.top + GAP), area.bottom - GAP - h) - diff.getBoundingClientRect().top;
}

function usePlacement(pickKey: string) {
  const bar = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = bar.current;
    const body = el?.closest(".diff")?.querySelector(".diff__body");
    if (!el || !body) return;
    const place = () => setTop(placeBar(el));
    place();
    body.addEventListener("scroll", place);
    window.addEventListener("resize", place);
    return () => { body.removeEventListener("scroll", place); window.removeEventListener("resize", place); };
  }, [pickKey]);
  return { bar, top };
}

export function PickedLinesBar({ mode, count, pickKey, act }: Props) {
  const { bar, top } = usePlacement(pickKey);
  return (
    <div ref={bar} className="pickbar" role="toolbar" aria-label="Picked lines" title="Esc clears the picked lines"
      style={{ top: top ?? 0, visibility: top === null ? "hidden" : "visible" }} onMouseDown={(e) => e.stopPropagation()}>
      <span className="pickbar__count">{count} {count === 1 ? "line" : "lines"}</span>
      {mode === "unstaged" && <button className="pickbar__btn pickbar__btn--danger" onClick={act.discard} data-keys={DELETE_KEYS}>Discard <kbd className="kbd">{DELETE_KEYS}</kbd></button>}
      {mode === "unstaged"
        ? <button className="pickbar__btn pickbar__btn--primary" onClick={act.stage} data-keys="S">Stage <kbd className="kbd">S</kbd></button>
        : <button className="pickbar__btn pickbar__btn--primary" onClick={act.unstage} data-keys="U">Unstage <kbd className="kbd">U</kbd></button>}
    </div>
  );
}
