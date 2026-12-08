// What the Files view marks changes against: the last commit, or where this branch started from its base branch.
// Lives beside FilesProvider: the sidebar (tree marks) unmounts when collapsed, but the editor bars still need it.
// Branch mode reads the merge base and the files changed since while the Files view shows, again on each reload.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { api } from "@/lib/api";
import type { BranchStart, FilesCompare } from "@/lib/types";

/** The commit the editor compares with, and how to name it ("the last commit", "origin/develop"). */
export interface CompareTarget {
  rev: string;
  since: string;
}

interface CompareValue {
  mode: FilesCompare;
  /** Branch mode: where the branch started; null while reading or when it couldn't be found (error says why). */
  start: BranchStart | null;
  error: string | null;
  /** The branch picked for this repository, or null to find one. */
  picked: string | null;
  setMode: (mode: FilesCompare) => void;
  pickBase: (base: string | null) => void;
  /** null: nothing to compare with yet. The last commit when the branch start can't be found. */
  target: CompareTarget | null;
}

const CompareContext = createContext<CompareValue | null>(null);

/** The branch start for the picked (or found) base. Keeps the last result while reading again after a reload. */
function useBranchStart(isOn: boolean, picked: string | null) {
  const { repo, reloadKey, view, data } = useRepo();
  const head = data.status?.head.oid ?? null;
  const [read, setRead] = useState<{ key: string; start: BranchStart | null; error: string | null } | null>(null);
  const key = `${repo.root}\0${picked ?? ""}`;
  const isShown = isOn && view === "files";
  useEffect(() => {
    if (!isShown) return;
    let isStale = false;
    void api.branchStart(repo.root, picked).then((res) => {
      if (!isStale) setRead({ key, start: res.success ? res.data : null, error: res.success ? null : res.error });
    });
    return () => { isStale = true; };
  }, [isShown, repo.root, picked, key, head, reloadKey]);
  return isOn && read?.key === key ? read : null;
}

function useCompareSettings() {
  const { repo } = useRepo();
  const { settings, patchSettings } = useSettings();
  const picked = settings.compareBases[repo.root] ?? null;
  const setMode = (filesCompare: FilesCompare) => void patchSettings({ filesCompare });
  const pickBase = (base: string | null) => void patchSettings((s) => {
    const { [repo.root]: _, ...rest } = s.compareBases;
    return { filesCompare: "branch", compareBases: base ? { ...rest, [repo.root]: base } : rest };
  });
  return { mode: settings.filesCompare, picked, setMode, pickBase };
}

export function FilesCompareProvider({ children }: { children: ReactNode }) {
  const { data } = useRepo();
  const { mode, picked, setMode, pickBase } = useCompareSettings();
  const read = useBranchStart(mode === "branch", picked);
  const head = data.status?.head.oid ?? null;
  const start = read?.start ?? null;
  // When the branch start can't be found, the marks fall back to the last commit (the sidebar says why).
  const lastCommit = head ? { rev: head, since: "the last commit" } : null;
  const target = mode !== "branch" || read?.error ? lastCommit : start && { rev: start.oid, since: start.base };
  return (
    <CompareContext.Provider value={{ mode, start, error: read?.error ?? null, picked, setMode, pickBase, target }}>
      {children}
    </CompareContext.Provider>
  );
}

export function useFilesCompare(): CompareValue {
  const value = useContext(CompareContext);
  if (!value) throw new Error("useFilesCompare needs FilesCompareProvider");
  return value;
}
