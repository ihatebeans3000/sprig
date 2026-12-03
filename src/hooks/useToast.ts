import { useCallback, useEffect, useRef, useState } from "react";

/** A button on the toast, e.g. "Restore" right after a discard or "Undo" after a commit. */
export interface ToastAction {
  label: string;
  run: () => void;
  /** Keeps the toast until it's pressed or closed, for offers that still matter later (a downloaded update). */
  stays?: boolean;
}

export interface ToastMessage {
  text: string;
  tone: "error" | "ok";
  action?: ToastAction;
}

const ERROR_MS = 8000;
const OK_MS = 2500;
/** A toast with a button stays longer so there is time to press it. */
const ACTION_MS = 8000;

/** One-line toast at the bottom of the screen. A new toast replaces the previous one. */
export function useToast() {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const showToast = useCallback((text: string, tone: ToastMessage["tone"], action?: ToastAction) => {
    window.clearTimeout(timer.current);
    setToast({ text, tone, action });
    if (action?.stays) return;
    timer.current = window.setTimeout(() => setToast(null), action ? ACTION_MS : tone === "error" ? ERROR_MS : OK_MS);
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const showError = useCallback((text: string) => showToast(text, "error"), [showToast]);
  const showDone = useCallback((text: string, action?: ToastAction) => showToast(text, "ok", action), [showToast]);
  return { toast, showError, showDone, dismissToast: () => setToast(null) };
}
