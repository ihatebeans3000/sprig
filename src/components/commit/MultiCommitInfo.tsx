// Top of the detail when several commits are selected: summary and actions (cherry-pick, revert, copy) plus the list of selected commits.
import { Avatar } from "@/components/Avatar";
import { useRepo } from "@/context/RepoContext";
import { useCommitCommands } from "@/hooks/useCommitCommands";
import { formatRelativeTime, shortenOid } from "@/lib/format";
import type { Commit } from "@/lib/types";

/** Whether the commits are adjacent in the list (each one's first parent is the next). If not, changes from commits in between end up in the combined change. */
const isContiguous = (picked: Commit[]) => picked.every((c, i) => i === picked.length - 1 || c.parents[0] === picked[i + 1].oid);

function MultiHeader({ picked }: { picked: Commit[] }) {
  const commits = useCommitCommands();
  const { data } = useRepo();
  const authors = [...new Set(picked.map((c) => c.authorName))];
  return (
    <div className="multi__head">
      <h3 className="info__subject">{picked.length} commits selected</h3>
      <p className="info__para">{shortenOid(picked[picked.length - 1].oid)} → {shortenOid(picked[0].oid)} · by {authors.slice(0, 3).join(", ")}{authors.length > 3 ? ` and ${authors.length - 3} more` : ""}</p>
      {!isContiguous(picked) && <p className="multi__note">These commits aren't next to each other, so the changes below also include the commits in between.</p>}
      <div className="multi__actions">
        <button className="btn btn--small" onClick={() => void commits.cherryPickMany(picked)}>Cherry-pick onto {data.status?.head.branch ?? "HEAD"}</button>
        <button className="btn btn--small" onClick={() => void commits.revertMany(picked)}>Revert…</button>
        <button className="btn btn--small" onClick={() => void commits.copyText(picked.map((c) => c.oid).join("\n"), "the commit hashes")}>Copy hashes</button>
      </div>
    </div>
  );
}

function MultiList({ picked }: { picked: Commit[] }) {
  return (
    <div className="multi__list">
      {picked.map((c) => (
        <div key={c.oid} className="multi__row">
          <Avatar name={c.authorName} email={c.authorEmail} oid={c.oid} size={18} />
          <span className="multi__subject" title={c.subject}>{c.subject}</span>
          <span className="multi__meta">{shortenOid(c.oid)} · {formatRelativeTime(c.authorTime)}</span>
        </div>
      ))}
    </div>
  );
}

export function MultiInfo({ picked }: { picked: Commit[] }) {
  return (
    <>
      <MultiHeader picked={picked} />
      <MultiList picked={picked} />
    </>
  );
}
