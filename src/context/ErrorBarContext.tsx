// Errors are shown in a bar under the toolbar, not in a toast: they stay until dismissed or until the next action
// starts. Without a repository screen (the welcome screen) there is no bar, so errors fall back to the toast.
import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

export interface ErrorNotice {
  /** What failed, e.g. "Pushing failed". Null: the text's first line is the summary. */
  title: string | null;
  text: string;
  seq: number;
}

interface ErrorBarValue {
  error: ErrorNotice | null;
  clear: () => void;
  /** Set while the bar is on screen; errors go to the toast otherwise. */
  host: React.MutableRefObject<boolean>;
}

const ErrorBarContext = createContext<ErrorBarValue | null>(null);
export const ErrorBarProvider = ErrorBarContext.Provider;

/** fallback: shows an error when no bar is on screen (the toast). */
export function useErrorNotices(fallback: (text: string) => void) {
  const [error, setError] = useState<ErrorNotice | null>(null);
  const seq = useRef(0);
  const host = useRef(false);
  const show = useCallback((text: string, title: string | null = null) => {
    if (!host.current) return fallback(title ? `${title}. ${text}` : text);
    setError({ title, text, seq: ++seq.current });
  }, [fallback]);
  const clear = useCallback(() => setError(null), []);
  const value = useMemo(() => ({ error, clear, host }), [error, clear]);
  return { show, clear, value };
}

export function useErrorBar(): ErrorBarValue {
  const value = useContext(ErrorBarContext);
  if (!value) throw new Error("useErrorBar needs ErrorBarProvider");
  return value;
}
