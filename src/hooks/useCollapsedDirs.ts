// Which folders of a changed-file tree are folded. All start open.
import { useState } from "react";

export function useCollapsedDirs() {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const toggle = (path: string) => setCollapsed((prev) => {
    const next = new Set(prev);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    return next;
  });
  /** Folds (or opens) these folders together, like a folder and every folder inside it. */
  const setMany = (paths: string[], isFolded: boolean) => setCollapsed((prev) => {
    const next = new Set(prev);
    for (const p of paths) if (isFolded) next.add(p); else next.delete(p);
    return next;
  });
  return { collapsed, toggle, setMany };
}
