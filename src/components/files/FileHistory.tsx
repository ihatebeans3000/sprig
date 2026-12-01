// Files view > history: commits that changed this file (left) and how the file changed in the selected commit (diff, right).
// "Show in History" filters the history view to this file.
import { useEffect, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { DiffHeader } from "@/components/DiffPanel";
import { DiffView } from "@/components/DiffView";
import { useRepo } from "@/context/RepoContext";
import { ColumnGrip, FILE_LIST_COLUMN } from "@/hooks/useColumnResize";
import { useSettings } from "@/context/SettingsContext";
import { useDiffLoader } from "@/hooks/useDiff";
import { api } from "@/lib/api";
import { formatRelativeTime, shortenOid } from "@/lib/format";
import { commitSides } from "@/lib/images";
import type { Result } from "@/lib/result";
import type { Commit, FileDiff } from "@/lib/types";

const LIMIT = 300;

function useFileCommits(path: string, rev: string | null) {
  const { repo, historyKey } = useRepo();
  const [state, setState] = useState<{ commits: Commit[]; error: string | null } | null>(null);
  useEffect(() => {
    let isStale = false;
    void api.fetchLog(repo.root, 0, LIMIT, { all: false, rev, path }).then((res) => {
      if (!isStale) setState(res.success ? { commits: res.data, error: null } : { commits: [], error: res.error });
    });
    return () => { isStale = true; };
  }, [repo.root, path, rev, historyKey]);
  return state;
}

/** This file's diff in that commit. Also finds renames (matches by the old name). */
function useCommitFileDiff(commit: Commit | null, path: string) {
  const { repo } = useRepo();
  const { diffOptions } = useSettings();
  const load = commit ? async (): Promise<Result<FileDiff>> => {
    const files = await api.fetchCommitFiles(repo.root, commit.oid);
    if (!files.success) return files;
    const file = files.data.find((f) => f.path === path || f.origPath === path);
    return file ? api.fetchCommitDiff(repo.root, commit.oid, file, diffOptions) : { success: false, error: "This commit doesn't change this file under its current name." };
  } : null;
  return useDiffLoader(commit, load, [repo.root, commit?.oid, path, diffOptions.context, diffOptions.ignoreWhitespace]);
}

export function FileHistory({ path, rev }: { path: string; rev: string | null }) {
  const state = useFileCommits(path, rev);
  const [picked, setPicked] = useState<Commit | null>(null);
  const shownPick = picked && state?.commits.some((c) => c.oid === picked.oid) ? picked : state?.commits[0] ?? null;
  const { state: diff, tag } = useCommitFileDiff(shownPick, path);
  if (!state) return <p className="diff__notice">Reading history…</p>;
  if (state.error) return <p className="diff__notice">{state.error}</p>;
  if (state.commits.length === 0) return <p className="diff__notice">No commits change this file.</p>;
  return (
    <div className="filehist">
      <FileCommitList commits={state.commits} picked={shownPick} onPick={setPicked} path={path} />
      {tag ? <DiffView header={<DiffHeader path={path} meta={`${shortenOid(tag.oid)} · ${tag.subject}`} />} state={diff} scrollKey={`${tag.oid}\0${path}`}
        images={(d) => commitSides(path, null, tag.parents[0] ?? null, tag.oid, d)} /> : <div className="empty-state" />}
    </div>
  );
}

function FileCommitRow({ commit: c, isPicked, onPick }: { commit: Commit; isPicked: boolean; onPick: (c: Commit) => void }) {
  return (
    <div role="option" aria-selected={isPicked} className={isPicked ? "filehist__row filehist__row--picked" : "filehist__row"} onClick={() => onPick(c)}>
      <Avatar name={c.authorName} email={c.authorEmail} oid={c.oid} size={18} hasTooltip={false} />
      <span className="filehist__subject">{c.subject}</span>
      <span className="filehist__meta">{c.authorName} · {formatRelativeTime(c.authorTime)} · {shortenOid(c.oid)}</span>
    </div>
  );
}

function FileCommitList({ commits, picked, onPick, path }: { commits: Commit[]; picked: Commit | null; onPick: (c: Commit) => void; path: string }) {
  const { setHistoryTarget, setView } = useRepo();
  const showAll = () => { setHistoryTarget({ all: true, rev: null, path }); setView("history"); };
  return (
    <div className="filehist__list">
      <ColumnGrip spec={FILE_LIST_COLUMN} label="Resize commit list" />
      <div className="filehist__head">
        <span>{commits.length >= LIMIT ? `Latest ${LIMIT} commits` : `${commits.length} ${commits.length === 1 ? "commit" : "commits"}`}</span>
        <button className="link-btn" onClick={showAll}>Show in History</button>
      </div>
      <div className="filehist__rows" role="listbox" aria-label="Commits that change this file">
        {commits.map((c) => <FileCommitRow key={c.oid} commit={c} isPicked={picked?.oid === c.oid} onPick={onPick} />)}
      </div>
    </div>
  );
}

