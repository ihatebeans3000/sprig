// Holding ⌘ (Windows: Ctrl) still for a moment shows each visible button's shortcut as a small badge; releasing hides them.
// Buttons opt in with data-keys="⇧⌘P". Moving the mouse, clicking or pressing another key while holding cancels,
// so ⌘+hover (go to definition) and ⌘+click (multi-select) never flash the badges.
import { useCallback, useEffect, useState } from "react";
import { IS_MAC } from "@/lib/shortcuts";

const HOLD_MS = 600;
const MOVE_SLOP = 6;
const BADGE_HEIGHT = 22;

interface Hint {
  id: number;
  label: string;
  x: number;
  y: number;
  /** Wide rows (sidebar items, tabs): pinned inside at the right edge so it doesn't cover the next row. */
  isInside: boolean;
}

const WIDE = 120;

/** Where the badge goes: inside the right edge of wide rows, otherwise centred below (above if no room). */
function placeHint(r: DOMRect): Pick<Hint, "x" | "y" | "isInside"> {
  if (r.width > WIDE) return { x: r.right - 8, y: r.top + r.height / 2, isInside: true };
  const below = r.bottom + BADGE_HEIGHT + 4 <= window.innerHeight;
  const x = Math.min(Math.max(r.left + r.width / 2, 28), window.innerWidth - 28);
  return { x, y: below ? r.bottom + 4 : r.top - BADGE_HEIGHT - 4, isInside: false };
}

/** Badges for elements that are on screen and not covered by something else (a dialog, a menu). */
function collectHints(): Hint[] {
  return [...document.querySelectorAll<HTMLElement>("[data-keys]")].flatMap((el, id) => {
    const label = el.dataset.keys;
    const r = el.getBoundingClientRect();
    if (!label || r.width === 0 || r.bottom < 0 || r.top > window.innerHeight) return [];
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!top || !el.contains(top)) return [];
    return [{ id, label, ...placeHint(r) }];
  });
}

const isModifier = (e: KeyboardEvent) => (IS_MAC ? e.key === "Meta" : e.key === "Control");

/** Calls onHold(true) after the modifier is held alone for HOLD_MS, onHold(false) when it ends. */
function useModifierHold(onHold: (isHeld: boolean) => void) {
  useEffect(() => {
    const s = { timer: 0, isShown: false, from: null as { x: number; y: number } | null, at: { x: 0, y: 0 } };
    const stop = () => {
      window.clearTimeout(s.timer);
      s.timer = 0;
      s.from = null;
      if (s.isShown) { s.isShown = false; onHold(false); }
    };
    const start = () => {
      stop();
      s.from = { ...s.at };
      s.timer = window.setTimeout(() => { s.isShown = true; onHold(true); }, HOLD_MS);
    };
    return listenForHold(s, start, stop);
  }, [onHold]);
}

type HoldState = { timer: number; isShown: boolean; from: { x: number; y: number } | null; at: { x: number; y: number } };

function listenForHold(s: HoldState, start: () => void, stop: () => void) {
  const down = (e: KeyboardEvent) => {
    if (!isModifier(e)) return stop();
    if (!e.repeat && !e.shiftKey && !e.altKey) start();
  };
  const up = (e: KeyboardEvent) => { if (isModifier(e)) stop(); };
  const move = (e: MouseEvent) => {
    s.at = { x: e.clientX, y: e.clientY };
    if (s.from && !s.isShown && Math.hypot(e.clientX - s.from.x, e.clientY - s.from.y) > MOVE_SLOP) stop();
  };
  const events: [string, EventListener][] = [["keydown", down as EventListener], ["keyup", up as EventListener], ["mousemove", move as EventListener], ["mousedown", stop], ["wheel", stop]];
  events.forEach(([name, fn]) => window.addEventListener(name, fn, true));
  window.addEventListener("blur", stop); // not captured: only the window losing focus (⌘Tab away), not every element blur
  return () => { stop(); events.forEach(([name, fn]) => window.removeEventListener(name, fn, true)); window.removeEventListener("blur", stop); };
}

export function ShortcutHints() {
  const [hints, setHints] = useState<Hint[]>([]);
  // Stable callback: the hold listener must not be re-attached on every render (that would hide the badges at once).
  const onHold = useCallback((isHeld: boolean) => setHints(isHeld ? collectHints() : []), []);
  useModifierHold(onHold);
  if (hints.length === 0) return null;
  return (
    <div className="key-hints" aria-hidden="true">
      {hints.map((h) => <span key={h.id} className={h.isInside ? "key-hint key-hint--inside" : "key-hint"} style={{ left: h.x, top: h.y }}>{h.label}</span>)}
    </div>
  );
}
