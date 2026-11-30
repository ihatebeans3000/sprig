// Find in Files dialog (⌘⇧F) state: query (searches after a 0.25 s pause in typing), options, scope (project / current file), results.
// Results: a few file-name matches on top, then matching lines in code below.
import { useEffect, useMemo, useState } from "react";
import { useFiles } from "@/context/FilesContext";
import { useRepo } from "@/context/RepoContext";
import { api } from "@/lib/api";
import { rankItems } from "@/lib/fuzzy";
import type { GrepHit, RepoFile } from "@/lib/types";

export interface FindOptions {
  caseSensitive: boolean;
  wholeWord: boolean;
  regex: boolean;
  scope: "project" | "file";
}

export type FindItem = { kind: "file"; path: string } | { kind: "hit"; hit: GrepHit };

const NAME_LIMIT = 6;
export const HIT_LIMIT = 1000;

/** Last search, carried over when the dialog reopens. */
export const remembered = { query: "", options: { caseSensitive: false, wholeWord: false, regex: false, scope: "project" } as FindOptions };

/** Initial query: the current single-line selection if any, else the last query. */
export function initialQuery(): string {
  const picked = window.getSelection()?.toString() ?? "";
  return picked && !picked.includes("\n") && picked.length <= 120 ? picked : remembered.query;
}

function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

function useFileList(): RepoFile[] {
  const { repo } = useRepo();
  const { rev } = useFiles();
  const [files, setFiles] = useState<RepoFile[]>([]);
  useEffect(() => { void api.listFiles(repo.root, rev).then((r) => r.success && setFiles(r.data)); }, [repo.root, rev]);
  return files;
}

type GrepState = { key: string; hits: GrepHit[]; error: string | null };

function useGrep(key: string, query: string, options: FindOptions, path: string | null): GrepState | null {
  const { repo } = useRepo();
  const { rev } = useFiles();
  const [state, setState] = useState<GrepState | null>(null);
  useEffect(() => {
    if (query.length < 2) return;
    let isStale = false;
    void api.grepFiles(repo.root, query, rev, { caseSensitive: options.caseSensitive, wholeWord: options.wholeWord, regex: options.regex, path }).then((res) => {
      if (!isStale) setState({ key, hits: res.success ? res.data : [], error: res.success ? null : res.error });
    });
    return () => { isStale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state?.key === key ? state : null;
}

export function useFindResults(query: string, options: FindOptions) {
  const { selected, rev } = useFiles();
  const files = useFileList();
  const settled = useDebounced(query.trim(), 250);
  const path = options.scope === "file" ? selected : null;
  const key = JSON.stringify([settled, options.caseSensitive, options.wholeWord, options.regex, path, rev]);
  const grep = useGrep(key, settled, options, path);
  const names = useMemo(() => (options.scope === "project" && !options.regex && settled ? rankItems(settled, files, (f) => f.path, NAME_LIMIT) : []), [files, settled, options.scope, options.regex]);
  const items: FindItem[] = [...names.map((f): FindItem => ({ kind: "file", path: f.path })), ...(grep?.hits ?? []).map((hit): FindItem => ({ kind: "hit", hit }))];
  const fileCount = new Set(grep?.hits.map((h) => h.path)).size;
  const isSearching = settled !== query.trim() || (settled.length >= 2 && !grep);
  return { key, items, hitCount: grep?.hits.length ?? 0, fileCount, isSearching, error: grep?.error ?? null, tooShort: query.trim().length < 2 };
}
