import { useCallback, useEffect, useRef, useState } from "react";

export interface ToastMessage {
  text: string;
  tone: "error" | "ok";
}

const ERROR_MS = 8000;
const OK_MS = 2500;

/** One-line toast at the bottom of the screen. A new toast replaces the previous one. */
export function useToast() {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const showToast = useCallback((text: string, tone: ToastMessage["tone"]) => {
    window.clearTimeout(timer.current);
    setToast({ text, tone });
    timer.current = window.setTimeout(() => setToast(null), tone === "error" ? ERROR_MS : OK_MS);
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const showError = useCallback((text: string) => showToast(text, "error"), [showToast]);
  const showDone = useCallback((text: string) => showToast(text, "ok"), [showToast]);
  return { toast, showError, showDone, dismissToast: () => setToast(null) };
}
