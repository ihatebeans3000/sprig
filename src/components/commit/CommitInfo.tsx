// Commit info band: author, committer, SHA, parents, children on the left; subject, ref chips, rejoined body (with links) on the right.
import { openUrl } from "@tauri-apps/plugin-opener";
import { Avatar } from "@/components/Avatar";
import { Icon } from "@/components/Icon";
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { useCommitCommands } from "@/hooks/useCommitCommands";
import { linkify, makeIssueLinker, reflow, type IssueLinker } from "@/lib/commitText";
import { formatDateTime, formatRelativeTime, shortenOid } from "@/lib/format";
import type { Commit, CommitDetails } from "@/lib/types";

function Person({ role, name, email, time, oid }: { role: string; name: string; email: string; time: number; oid: string }) {
  return (
    <div className="person">
      <Avatar name={name} email={email} oid={oid} size={32} />
      <div className="person__text">
        <div className="person__name">{name} <span className="person__role">{role}</span></div>
        <div className="person__email" title={email}>{email}</div>
        <div className="person__time">{formatDateTime(time)} · {formatRelativeTime(time)}</div>
      </div>
    </div>
  );
}

function OidLinks({ label, oids, onJump }: { label: string; oids: string[]; onJump: (oid: string) => void }) {
  if (oids.length === 0) return null;
  return (
    <div className="ids__row">
      <span className="ids__label">{label}</span>
      <span className="ids__value">{oids.map((o) => <button key={o} className="oid-link" title={`Show ${o}`} onClick={() => onJump(o)}>{shortenOid(o)}</button>)}</span>
    </div>
  );
}

interface PeopleProps {
  commit: Commit;
  details: CommitDetails | null;
  childOids: string[];
  onJump: (oid: string) => void;
}

/** Author, committer (if different), SHA (copy), parents and children (click to go to that commit). */
export function CommitPeople({ commit, details, childOids, onJump }: PeopleProps) {
  const { copyText } = useCommitCommands();
  const sameCommitter = !details || (details.committerEmail === commit.authorEmail && details.committerName === commit.authorName);
  return (
    <div className="info__people">
      <Person role="authored" name={commit.authorName} email={commit.authorEmail} time={commit.authorTime} oid={commit.oid} />
      {!sameCommitter && details && <Person role="committed" name={details.committerName} email={details.committerEmail} time={details.committerTime} oid={commit.oid} />}
      <div className="ids">
        <div className="ids__row">
          <span className="ids__label">SHA</span>
          <button className="oid-copy" title="Copy the full commit hash" onClick={() => void copyText(commit.oid, "the commit hash")}>{commit.oid.slice(0, 12)} <Icon name="copy" size={11} /></button>
        </div>
        <OidLinks label={commit.parents.length > 1 ? "Parents" : "Parent"} oids={commit.parents} onJump={onJump} />
        <OidLinks label={childOids.length > 1 ? "Children" : "Child"} oids={childOids} onJump={onJump} />
      </div>
    </div>
  );
}

function Linked({ text, linker }: { text: string; linker: IssueLinker }) {
  return <>{linkify(text, linker).map((t, i) => (t.href ? <a key={i} href={t.href} onClick={(e) => { e.preventDefault(); void openUrl(t.href ?? ""); }}>{t.text}</a> : <span key={i}>{t.text}</span>))}</>;
}

/** Subject and body. Hard-wrapped body lines are rejoined into paragraphs; list and code lines stay as they are. */
export function CommitMessage({ commit, details }: { commit: Commit; details: CommitDetails | null }) {
  const { data } = useRepo();
  const { settings } = useSettings();
  const linker = makeIssueLinker(settings.issueUrl, data.remotes, data.accounts);
  const body = (details?.message ?? "").split("\n").slice(1).join("\n").trim();
  return (
    <div className="info__message">
      <h3 className="info__subject"><Linked text={commit.subject} linker={linker} /></h3>
      {reflow(body).map((b, i) =>
        b.kind === "pre" ? <pre key={i} className="info__pre">{b.lines.map((l) => l.replace(/^( {4}|\t)/, "")).join("\n")}</pre>
          : b.kind === "list" ? <ul key={i} className="info__list">{b.lines.map((l, j) => <li key={j}><Linked text={l.replace(/^\s*([-*•]|\d+[.)])\s+/, "")} linker={linker} /></li>)}</ul>
            : <p key={i} className="info__para"><Linked text={b.lines[0]} linker={linker} /></p>)}
    </div>
  );
}
