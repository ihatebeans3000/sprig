// Palette (⌘T / Shift twice) results: actions, branches, files, commits, tags, recent repos.
import { useEffect, useState } from "react";
import type { IconName } from "@/components/Icon";
import { useShowInHistory } from "@/components/sidebarMenus";
import { useFiles } from "@/context/FilesContext";
import { useRepo } from "@/context/RepoContext";
import { useRunCommand } from "@/context/ShortcutContext";
import { useBranchCommands } from "@/hooks/useBranchCommands";
import { api } from "@/lib/api";
import { formatRelativeTime, shortParent, shortenOid, splitPath } from "@/lib/format";
import { rankItems, scoreMatch } from "@/lib/fuzzy";
import { COMMANDS, keyLabel } from "@/lib/shortcuts";
import type { Commit } from "@/lib/types";

export type PaletteGroup = "Actions" | "Branches" | "Files" | "Commits" | "Tags" | "Repositories";

export interface PaletteItem {
  key: string;
  group: PaletteGroup;
  title: string;
  detail?: string;
  hint?: string;
  icon: IconName;
  searchText?: string;
  run: () => void;
  /** Secondary action, run with ⌘↵ / Ctrl+↵. */
  alt?: { label: string; run: () => void };
}

type Sources = Record<PaletteGroup, PaletteItem[]>;

const LIMITS: Record<PaletteGroup, number> = { Actions: 5, Branches: 6, Files: 8, Commits: 6, Tags: 4, Repositories: 6 };
const ORDER: PaletteGroup[] = ["Actions", "Branches", "Files", "Commits", "Tags", "Repositories"];

/** Ranks each group and puts the group with the best match first. Commits are already picked by the backend. */
export function rankPalette(query: string, sources: Sources): PaletteItem[] {
  const q = query.trim();
  if (!q) return [...sources.Repositories.slice(0, 6), ...sources.Branches.slice(0, 4), ...sources.Actions.slice(0, 5)];
  const ranked = ORDER.map((group) => {
    const items = group === "Commits"
      ? sources.Commits.slice(0, LIMITS.Commits)
      : rankItems(q, sources[group], (i) => i.searchText ?? i.title, LIMITS[group]);
    const top = group === "Commits" ? 0 : scoreMatch(q, items[0]?.searchText ?? items[0]?.title ?? "") ?? 0;
    return { items, top };
  });
  return ranked.filter((g) => g.items.length > 0).sort((a, b) => b.top - a.top).flatMap((g) => g.items);
}

function useTrackedFiles(root: string) {
  const [files, setFiles] = useState<string[]>([]);
  useEffect(() => {
    void api.fetchTrackedFiles(root).then((res) => res.success && setFiles(res.data));
  }, [root]);
  return files;
}

/** Recent repos → this repo's worktrees → repos found in dev folders. Excludes the one open now and ones whose folder is gone. */
function useProjectItems(onOpenRepo: (path: string) => void): PaletteItem[] {
  const { repo, data } = useRepo();
  const [paths, setPaths] = useState<{ recent: string[]; found: string[] }>({ recent: [], found: [] });
  useEffect(() => {
    void Promise.all([api.fetchRecentRepos(), api.discoverRepos()]).then(async ([r, f]) => {
      const recent = r.success ? r.data : [];
      const gone = await api.missingRepos(recent);
      setPaths({ recent: recent.filter((p) => !(gone.success && gone.data.includes(p))), found: f.success ? f.data : [] });
    });
  }, []);
  const worktreeOf = new Map(data.worktrees.map((w) => [w.path, w]));
  const all = [...paths.recent, ...data.worktrees.map((w) => w.path), ...paths.found];
  return [...new Set(all)].filter((p) => p !== repo.root).map((p) => {
    const wt = worktreeOf.get(p);
    const detail = wt ? `worktree · ${wt.branch ?? "detached"}` : shortParent(p);
    return { key: `r:${p}`, group: "Repositories", title: splitPath(p).name, detail, icon: wt ? "worktree" : "folder", searchText: p, run: () => onOpenRepo(p) };
  });
}

/** Searches commit messages, authors and hashes shortly after typing stops. Drops late results. */
function useCommitSearch(root: string, query: string) {
  const [found, setFound] = useState<Commit[]>([]);
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return setFound([]);
    let isStale = false;
    const timer = window.setTimeout(() => {
      void api.searchCommits(root, q).then((res) => !isStale && setFound(res.success ? res.data : []));
    }, 180);
    return () => { isStale = true; window.clearTimeout(timer); };
  }, [root, query]);
  return found;
}

function useRefItems(): Pick<Sources, "Branches" | "Tags"> {
  const { data } = useRepo();
  const show = useShowInHistory();
  const { checkout } = useBranchCommands();
  const branches = [...data.branches].sort((a, b) => Number(a.remote) - Number(b.remote) || b.committedAt - a.committedAt);
  return {
    Branches: branches.map((b) => ({
      key: `b:${b.name}`, group: "Branches", title: b.name, icon: "branch",
      detail: b.current ? "current" : b.remote ? "remote" : undefined,
      run: () => show(b.oid, b.name),
      alt: b.current ? undefined : { label: "check out", run: () => void checkout(b) },
    })),
    Tags: data.tags.map((t) => ({ key: `t:${t.name}`, group: "Tags", title: t.name, icon: "tag", run: () => show(t.oid, t.name) })),
  };
}

/**
 * ↵ shows the file's code in the Files view (the working tree version: the list is the working tree's files).
 * ⌘↵ shows its history.
 */
function useFileItems(root: string): PaletteItem[] {
  const paths = useTrackedFiles(root);
  const { setHistoryTarget, setView } = useRepo();
  const files = useFiles();
  const showCode = (path: string) => {
    if (files.rev === null) files.openFile(path);
    else void files.browseAt(null, path);
    files.setTab("content");
    setView("files");
  };
  return paths.map((path) => {
    const { dir, name } = splitPath(path);
    return {
      key: `f:${path}`, group: "Files", title: name, detail: dir, icon: "file", searchText: path, run: () => showCode(path),
      alt: { label: "history", run: () => { setHistoryTarget({ all: false, rev: null, path }); setView("history"); } },
    };
  });
}

function commitItems(commits: Commit[], show: (oid: string, label: string) => void): PaletteItem[] {
  return commits.map((c) => ({
    key: `c:${c.oid}`, group: "Commits", title: c.subject, icon: "commit",
    detail: `${shortenOid(c.oid)} · ${c.authorName} · ${formatRelativeTime(c.authorTime)}`,
    run: () => show(c.oid, c.oid),
  }));
}

export function usePaletteItems(query: string, onOpenRepo: (path: string) => void): PaletteItem[] {
  const { repo } = useRepo();
  const run = useRunCommand();
  const show = useShowInHistory();
  const refs = useRefItems();
  const files = useFileItems(repo.root);
  const commits = useCommitSearch(repo.root, query);
  const projects = useProjectItems(onOpenRepo);
  return rankPalette(query, {
    Actions: COMMANDS.filter((c) => c.id !== "search").map((c) => ({
      key: `a:${c.id}`, group: "Actions", title: c.label, hint: keyLabel(c.id), icon: "command", run: () => run(c.id),
    })),
    ...refs,
    Files: files,
    Commits: commitItems(commits, show),
    Repositories: projects,
  });
}
