// The shown file as it was at the commit the Files view compares with (the last commit, or where the branch started),
// for marking the lines changed since.
import { useEffect, useState } from "react";
import { useFilesCompare } from "@/context/FilesCompareContext";
import { useRepo } from "@/context/RepoContext";
import type { ShownFile } from "@/hooks/useFileContent";
import { api } from "@/lib/api";

export interface BaseVersion {
  text: string;
  /** How to name it: "the last commit", "origin/develop". */
  since: string;
}

/** Where the file was before a rename (git reports it), so a renamed file still compares with its old content. */
function useOldPath(path: string | null): string | null {
  const { data } = useRepo();
  const { mode, start } = useFilesCompare();
  const changes = mode === "branch" ? start?.files : data.status?.staged;
  return path && (changes?.find((f) => f.path === path)?.origPath ?? path);
}

/**
 * The compared commit's text of the shown working tree file. null while reading, and when there's nothing to compare
 * with: browsing a commit, a file outside the repository, no commit yet, or a file that commit doesn't have.
 */
export function useBaseVersion(shown: ShownFile | null): BaseVersion | null {
  const { repo } = useRepo();
  const { target } = useFilesCompare();
  const path = shown && !shown.rev && !shown.label ? shown.path : null;
  const oldPath = useOldPath(path);
  const [rev, since] = [target?.rev ?? null, target?.since ?? ""];
  const key = oldPath && rev ? `${repo.root}\0${rev}\0${oldPath}` : "";
  const [read, setRead] = useState<{ key: string; text: string | null } | null>(null);
  useEffect(() => {
    if (!oldPath || !rev) return;
    let isStale = false;
    void api.readFile(repo.root, oldPath, rev).then((res) => !isStale && setRead({ key, text: res.success ? res.data.text : null }));
    return () => { isStale = true; };
  }, [repo.root, oldPath, rev, key]);
  return read?.key === key && read.text !== null ? { text: read.text, since } : null;
}
