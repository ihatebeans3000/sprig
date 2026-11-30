// While a dialog is open, Esc closes it wherever focus is (even if clicking empty space dropped focus). Esc during IME composition cancels the composition, so it's skipped.
import { useEffect, useLayoutEffect, useRef } from "react";

export function useEscapeKey(onEscape: () => void) {
  const latest = useRef(onEscape);
  useLayoutEffect(() => { latest.current = onEscape; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      e.preventDefault();
      latest.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
