// Commit message input. ⌘/Ctrl+Enter commits. Amending the last commit only for commits not yet pushed.
import { useState } from "react";
import { useRepo } from "@/context/RepoContext";
import { useUndoCommit } from "@/hooks/useRecover";
import { api } from "@/lib/api";
import { write } from "@/lib/apiWrite";
import { IS_MAC } from "@/lib/shortcuts";
import type { HeadState } from "@/lib/types";

const AMEND_LOCKED = "The last commit is already pushed. Amending it would rewrite shared history.";

/** Never amends a commit already on the remote (has upstream, nothing ahead). Nothing to amend before the first commit either. */
function canAmendHead(head: HeadState): boolean {
  if (head.unborn) return false;
  return !(head.upstream && head.ahead === 0);
}

/** The toast after a commit offers Undo: back to the HEAD from right before (so an amend is undone too), changes staged again. */
function undoableDone(head: HeadState | undefined, amend: boolean, undo: (made: string, before: string | null) => Promise<void>) {
  const before = head?.unborn ? null : head?.oid ?? null;
  return (made: string) => ({ text: amend ? "Amended the last commit." : "Committed.", action: { label: "Undo", run: () => void undo(made, before) } });
}

/** Input state and whether a commit is possible. Turning on amend fills in the last message. Clears on success. */
function useCommitForm() {
  const { repo, data, busy, runTask } = useRepo();
  const undo = useUndoCommit();
  const [message, setMessage] = useState("");
  const [wantsAmend, setWantsAmend] = useState(false);
  const head = data.status?.head;
  const canAmend = !!head && canAmendHead(head);
  const amend = wantsAmend && canAmend;
  const stagedCount = data.status?.staged.length ?? 0;
  const canCommit = !busy && (amend || (stagedCount > 0 && message.trim().length > 0));
  const setAmend = (on: boolean) => { setWantsAmend(on); if (on && !message.trim() && head?.oid) void api.fetchCommitMessage(repo.root, head.oid).then((r) => r.success && setMessage(r.data.trim())); };
  const submit = async () => {
    if (!canCommit) return;
    const ok = await runTask(amend ? "Amending" : "Committing", () => write.commitChanges(repo.root, message, amend), undoableDone(head, amend, undo));
    if (ok) { setMessage(""); setWantsAmend(false); }
  };
  return { message, setMessage, amend, setAmend, canAmend, canCommit, submit, stagedCount };
}

export function CommitBox() {
  const form = useCommitForm();
  return (
    <div className="commitbox">
      <textarea className="commitbox__input" value={form.message} spellCheck={false} aria-label="Commit message"
        placeholder={form.amend ? "Leave empty to keep the last message" : "Commit message"}
        onChange={(e) => form.setMessage(e.target.value)}
        onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === "Enter" && void form.submit()} />
      <CommitActions form={form} />
    </div>
  );
}

function CommitActions({ form }: { form: ReturnType<typeof useCommitForm> }) {
  return (
    <div className="commitbox__row">
      <label className="check" title={form.canAmend ? undefined : AMEND_LOCKED}>
        <input type="checkbox" checked={form.amend} disabled={!form.canAmend} onChange={(e) => form.setAmend(e.target.checked)} />
        Amend last commit
      </label>
      <span className="commitbox__hint"><kbd className="kbd">{IS_MAC ? "⌘↵" : "Ctrl+↵"}</kbd></span>
      <button className="btn btn--primary" disabled={!form.canCommit} onClick={() => void form.submit()}>
        {form.amend ? "Amend" : form.stagedCount > 0 ? `Commit ${form.stagedCount}` : "Commit"}
      </button>
    </div>
  );
}
