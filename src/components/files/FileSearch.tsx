// Search results in the files view sidebar: file name matches on top, lines found in file contents (code) below (grouped by file).
// Content search starts at 2 characters and waits briefly (0.2 s) while typing. Clicking a line goes to that line in that file and selects the match.
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { useFiles } from "@/context/FilesContext";
import { useRepo } from "@/context/RepoContext";
import { api } from "@/lib/api";
import { rankItems } from "@/lib/fuzzy";
import type { GrepHit, RepoFile } from "@/lib/types";

type GrepState = { query: string; hits: GrepHit[] | null; error: string | null };

function useGrep(query: string): GrepState | null {
  const { repo } = useRepo();
  const { rev } = useFiles();
  const q = query.trim();
  const [state, setState] = useState<GrepState | null>(null);
  useEffect(() => {
    if (q.length < 2) return;
    let isStale = false;
    const timer = window.setTimeout(() => {
      void api.grepFiles(repo.root, q, rev).then((res) => !isStale && setState({ query: q, hits: res.success ? res.data : null, error: res.success ? null : res.error }));
    }, 200);
    return () => { isStale = true; window.clearTimeout(timer); };
  }, [repo.root, rev, q]);
  return state?.query === q ? state : null;
}

/** Wraps occurrences of query in <mark> (case-insensitive). */
function Highlighted({ text, query }: { text: string; query: string }) {
  const q = query.toLowerCase();
  if (!q) return <>{text}</>;
  const lower = text.toLowerCase();
  const parts: React.ReactNode[] = [];
  let from = 0;
  for (let at = lower.indexOf(q); at >= 0; at = lower.indexOf(q, from)) {
    parts.push(text.slice(from, at), <mark key={at}>{text.slice(at, at + q.length)}</mark>);
    from = at + q.length;
  }
  parts.push(text.slice(from));
  return <>{parts}</>;
}

const splitAt = (path: string) => { const cut = path.lastIndexOf("/"); return { dir: path.slice(0, cut + 1), name: path.slice(cut + 1) }; };

export function FileSearchResults({ files, query }: { files: RepoFile[]; query: string }) {
  const names = useMemo(() => rankItems(query.trim(), files, (f) => f.path, 30), [files, query]);
  const grep = useGrep(query);
  return (
    <div className="sidebar__scroll file-search">
      <div className="file-search__head">File names <span>{names.length}</span></div>
      {names.length ? names.map((f) => <NameRow key={f.path} path={f.path} />) : <div className="side-empty">No file names match</div>}
      <ContentHits grep={grep} query={query.trim()} />
    </div>
  );
}

function NameRow({ path }: { path: string }) {
  const { selected, openFile, setTab } = useFiles();
  const { dir, name } = splitAt(path);
  return (
    <div className={selected === path ? "side-row file-search__row side-row--shown" : "side-row file-search__row"} onClick={() => { openFile(path); setTab("content"); }} title={path}>
      <Icon name="file" size={14} />
      <span className="side-row__name">{name}<span className="file-tree__dir">{dir}</span></span>
    </div>
  );
}

function HitGroup({ path, hits, query }: { path: string; hits: GrepHit[]; query: string }) {
  const { openAt } = useFiles();
  const { dir, name } = splitAt(path);
  return (
    <>
      <div className="file-search__file" title={path}><Icon name="file" size={13} />{name}<span className="file-tree__dir">{dir}</span></div>
      {hits.map((h) => (
        <div key={h.line} className="side-row file-search__hit" onClick={() => openAt(path, h.line, query, { highlight: true })}>
          <span className="file-search__no">{h.line}</span>
          <span className="file-search__text"><Highlighted text={h.text.trimStart()} query={query} /></span>
        </div>
      ))}
    </>
  );
}

function ContentHits({ grep, query }: { grep: GrepState | null; query: string }) {
  const groups = useMemo(() => {
    const byFile = new Map<string, GrepHit[]>();
    for (const h of grep?.hits ?? []) byFile.set(h.path, [...(byFile.get(h.path) ?? []), h]);
    return [...byFile.entries()];
  }, [grep]);
  const count = grep?.hits?.length ?? 0;
  const head = <div className="file-search__head">In files <span>{grep?.hits ? `${count}${count >= 400 ? "+" : ""} in ${groups.length}` : ""}</span></div>;
  if (query.length < 2) return <>{head}<div className="side-empty">Type 2 or more letters to search code</div></>;
  if (!grep) return <>{head}<div className="side-empty">Searching…</div></>;
  if (grep.error || count === 0) return <>{head}<div className="side-empty">{grep.error ?? "No code matches"}</div></>;
  return (
    <>
      {head}
      {groups.map(([path, hits]) => <HitGroup key={path} path={path} hits={hits} query={query} />)}
    </>
  );
}
