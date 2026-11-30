// Dialogs opened from menus deep in the repository screen (e.g. "Edit history from here" on a commit).
import { createContext, useContext, type ReactNode } from "react";

interface ScreenDialogs {
  /** Opens "Edit history" for the commits from this one up to HEAD. */
  openRebase: (fromOid: string) => void;
}

const ScreenDialogsContext = createContext<ScreenDialogs | null>(null);

export function ScreenDialogsProvider({ value, children }: { value: ScreenDialogs; children: ReactNode }) {
  return <ScreenDialogsContext.Provider value={value}>{children}</ScreenDialogsContext.Provider>;
}

export function useScreenDialogs(): ScreenDialogs {
  const value = useContext(ScreenDialogsContext);
  if (!value) throw new Error("useScreenDialogs needs ScreenDialogsProvider");
  return value;
}
