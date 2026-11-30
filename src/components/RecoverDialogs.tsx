// "Restore discarded changes" (backups kept before every discard) and "Branch history" (where the current branch
// pointed: before commits, resets, amends, rebases, merges). Both open from the Repository menu and the search palette.
import { useEffect, useState } from "react";
import { useDialogs } from "@/context/DialogContext";
import { useRepo } from "@/context/RepoContext";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { useRestore } from "@/hooks/useRecover";
import { recoverApi } from "@/lib/apiRecover";
import { formatRelativeTime, shortenOid } from "@/lib/format";
import type { Backup, BranchHistory } from "@/lib/recoverTypes";
import type { Result } from "@/lib/result";

/** Loads once when the dialog opens. */
function useLoaded<T>(load: () => Promise<Result<T>>): { data: T | null; error: string | null } {
  const [state, setState] = useState<{ data: T | null; error: string | null }>({ data: null, error: null });
  useEffect(() => {
    void load().then((r) => setState(r.success ? { data: r.data, error: null } : { data: null, error: r.error }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return state;
}

function Frame({ title, note, onClose, children }: { title: string; note: string; onClose: () => void; children: React.ReactNode }) {
  useEscapeKey(onClose);
  return (
    <div className="overlay overlay--top" onMouseDown={onClose}>
      <div className="recover" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <div className="recover__head"><h2 className="recover__title">{title}</h2><button className="btn btn--small" onClick={onClose}>Close</button></div>
        <p className="recover__note">{note}</p>
        <div className="recover__list">{children}</div>
      </div>
    </div>
  );
}

const fileList = (b: Backup) => {
  const names = b.files.map((f) => f.path.slice(f.path.lastIndexOf("/") + 1));
  return names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
};

export function BackupsDialog({ onClose }: { onClose: () => void }) {
  const { repo } = useRepo();
  const { restore } = useRestore();
  const { data, error } = useLoaded(() => recoverApi.listBackups(repo.root));
  return (
    <Frame title="Restore discarded changes" note="A copy is kept before every discard, Ours/Theirs and restore: the latest 100, for 30 days." onClose={onClose}>
      {error && <p className="pref__error">{error}</p>}
      {data?.length === 0 && <p className="recover__empty">Nothing has been discarded in this repository yet.</p>}
      {data?.map((b) => (
        <div key={b.id} className="recover__row">
          <span className="recover__what"><b>{b.reason}</b> · {fileList(b)}</span>
          <span className="recover__when" title={new Date(b.time * 1000).toLocaleString()}>{formatRelativeTime(b.time)}</span>
          <button className="btn btn--small" onClick={() => { onClose(); restore(b); }}>Restore</button>
        </div>
      ))}
    </Frame>
  );
}

function useRestoreBranch(history: BranchHistory | null, onClose: () => void) {
  const { repo, runTask } = useRepo();
  const { confirm } = useDialogs();
  return async (oid: string) => {
    if (!history) return;
    const ok = await confirm({
      title: `Move ${history.branch} back to ${shortenOid(oid)}?`, confirmLabel: "Move branch",
      message: "Your uncommitted changes are kept. Later commits stay listed here, so you can move forward again.",
    });
    if (!ok) return;
    onClose();
    await runTask("Moving branch", () => recoverApi.restoreBranch(repo.root, oid), () => `${history.branch} is now at ${shortenOid(oid)}.`);
  };
}

export function BranchHistoryDialog({ onClose }: { onClose: () => void }) {
  const { repo } = useRepo();
  const { data, error } = useLoaded(() => recoverApi.branchReflog(repo.root));
  const restore = useRestoreBranch(data, onClose);
  return (
    <Frame title={data ? `History of ${data.branch}` : "Branch history"} note="Where this branch pointed, newest first. Move it back to undo a reset, an amend, a rebase or a merge." onClose={onClose}>
      {error && <p className="pref__error">{error}</p>}
      {data?.entries.map((e, i) => (
        <div key={`${e.oid}-${i}`} className="recover__row">
          <span className="recover__what"><code className="recover__oid">{shortenOid(e.oid)}</code> {e.action}</span>
          <span className="recover__when" title={new Date(e.time * 1000).toLocaleString()}>{formatRelativeTime(e.time)}</span>
          {i === 0 ? <span className="recover__now">now</span> : <button className="btn btn--small" onClick={() => void restore(e.oid)}>Move here</button>}
        </div>
      ))}
    </Frame>
  );
}
