// Which git Sprig runs, asked again whenever the window comes back: git may have been installed meanwhile.
import { useCallback, useEffect, useState } from "react";
import { appApi } from "@/lib/apiApp";
import type { GitInfo } from "@/lib/gitInfo";

export function useGitInfo(key: unknown = null) {
  const [info, setInfo] = useState<GitInfo | null>(null);
  const reload = useCallback(() => {
    void appApi.fetchGitInfo().then((res) => res.success && setInfo(res.data));
  }, []);
  useEffect(() => reload(), [reload, key]);
  useEffect(() => {
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, [reload]);
  return { info, reload };
}

/** "Using git version 2.56.1, included with Sprig" or "Using git version 2.50.1 (/usr/bin/git)". */
export function describeGit(info: GitInfo | null): string {
  if (!info) return "Checking…";
  if (!info.version) return info.error ?? "Git didn't answer.";
  if (info.source === "bundled") return `Using ${info.version}, included with Sprig`;
  return info.path ? `Using ${info.version} (${info.path})` : `Using ${info.version}`;
}
