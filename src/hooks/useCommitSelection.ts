// Commit selection in history: click selects one, ⌘(Ctrl)+click toggles, Shift+click selects a range from the anchor commit.
import { useCallback, useState } from "react";
import { IS_MAC } from "@/lib/shortcuts";
import type { Commit } from "@/lib/types";

interface Selection {
  /** Anchor commit (shown in detail, start of a Shift range). */
  primary: Commit | null;
  oids: Set<string>;
}

function rangeOids(commits: Commit[], from: string, to: string): Set<string> {
  const [a, b] = [commits.findIndex((c) => c.oid === from), commits.findIndex((c) => c.oid === to)];
  if (a < 0 || b < 0) return new Set([to]);
  return new Set(commits.slice(Math.min(a, b), Math.max(a, b) + 1).map((c) => c.oid));
}

function toggled(s: Selection, c: Commit, commits: Commit[]): Selection {
  const oids = new Set(s.oids);
  if (!oids.delete(c.oid)) return { primary: c, oids: oids.add(c.oid) };
  const primary = s.primary?.oid === c.oid ? commits.find((x) => oids.has(x.oid)) ?? null : s.primary;
  return { primary, oids };
}

export function useCommitSelection(commits: Commit[]) {
  const [sel, setSel] = useState<Selection>({ primary: null, oids: new Set() });
  const select = useCallback((c: Commit | null) => setSel({ primary: c, oids: new Set(c ? [c.oid] : []) }), []);
  const click = (c: Commit, e: React.MouseEvent) => {
    if (e.shiftKey && sel.primary) return setSel((s) => ({ primary: s.primary, oids: rangeOids(commits, s.primary?.oid ?? c.oid, c.oid) }));
    if (IS_MAC ? e.metaKey : e.ctrlKey) return setSel((s) => toggled(s, c, commits));
    select(c);
  };
  /** Selected commits (list order = newest first). */
  const picked = commits.filter((c) => sel.oids.has(c.oid));
  return { primary: sel.primary, oids: sel.oids, picked, select, click };
}
