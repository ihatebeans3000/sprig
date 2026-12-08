// The shown file as it is in the last commit, for marking the lines changed since (Files view).
import { useEffect, useState } from "react";
import { useRepo } from "@/context/RepoContext";
import type { ShownFile } from "@/hooks/useFileContent";
import { api } from "@/lib/api";

/**
 * The last commit's text of the shown working tree file. null while reading, and when there's nothing to compare with:
 * browsing a commit, a file outside the repository, no commit yet, or a file the last commit doesn't have (or can't show as text).
 * Read again when HEAD moves (commit, checkout, reset), so the marks follow.
 */
export function useHeadVersion(shown: ShownFile | null): string | null {
  const { repo, data } = useRepo();
  const head = data.status?.head.oid ?? null;
  const path = shown && !shown.rev && !shown.label ? shown.path : null;
  const key = path && head ? `${repo.root}\0${head}\0${path}` : "";
  const [read, setRead] = useState<{ key: string; text: string | null } | null>(null);
  useEffect(() => {
    if (!path || !head) return;
    let isStale = false;
    void api.readFile(repo.root, path, head).then((res) => !isStale && setRead({ key, text: res.success ? res.data.text : null }));
    return () => { isStale = true; };
  }, [repo.root, path, head, key]);
  return read?.key === key ? read.text : null;
}
