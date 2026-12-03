// Commit message input. ⌘↵ commits; ⌘⇧↵ (or "Push too" ticked) pushes right after, from anywhere in the Changes view.
// While ⇧⌘ is held, "Push too" shows ticked and the button says "& push". Windows uses Ctrl. Amending the last
// commit only for commits not yet pushed.
import { useEffect, useRef, useState } from "react";
import { useCommandHandlers } from "@/context/ShortcutContext";
import { useRepo } from "@/context/RepoContext";
import { useUndoCommit } from "@/hooks/useRecover";
import { api } from "@/lib/api";
import { write } from "@/lib/apiWrite";
import { useRemoteCommands } from "@/hooks/useRemoteCommands";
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

/** Whether ⇧⌘ (Windows: Shift+Ctrl) is held right now; let go, or the window loses focus, and it's off. */
function usePushKeysHeld(): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const read = (e: KeyboardEvent) => setHeld(e.shiftKey && (IS_MAC ? e.metaKey : e.ctrlKey));
    const off = () => setHeld(false);
    window.addEventListener("keydown", read);
    window.addEventListener("keyup", read);
    window.addEventListener("blur", off);
    return () => { window.removeEventListener("keydown", read); window.removeEventListener("keyup", read); window.removeEventListener("blur", off); };
  }, []);
  return held;
}

/** Push right after committing: possible on a branch, with a remote. Ticked, or ⇧⌘ held. */
function usePushToo() {
  const { data } = useRepo();
  const remote = useRemoteCommands();
  const [wantsPush, setWantsPush] = useState(false);
  const isHeld = usePushKeysHeld();
  const head = data.status?.head;
  const canPush = data.remotes.length > 0 && !!head?.branch && !head.detached;
  return { pushToo: (wantsPush || isHeld) && canPush, isTicked: wantsPush && canPush, setPushToo: setWantsPush, canPush, pushNow: remote.pushNow };
}

/** Input state and whether a commit is possible. Turning on amend fills in the last message. Clears on success. */
/** Amend: only when the last commit isn't pushed. Turning it on fills in the last message if none is typed. */
function useAmend(message: string, setMessage: (m: string) => void) {
  const { repo, data } = useRepo();
  const [wantsAmend, setWantsAmend] = useState(false);
  const head = data.status?.head;
  const canAmend = !!head && canAmendHead(head);
  const setAmend = (on: boolean) => { setWantsAmend(on); if (on && !message.trim() && head?.oid) void api.fetchCommitMessage(repo.root, head.oid).then((r) => r.success && setMessage(r.data.trim())); };
  return { amend: wantsAmend && canAmend, canAmend, setAmend };
}

/** After a squash merge, or a merge, revert or cherry-pick that stopped before committing, git has the message ready:
 *  an empty box starts with it. Each prepared message fills the box once, so clearing it sticks. */
function usePreparedMessage(isEmpty: boolean, setMessage: (m: string) => void) {
  const { repo, reloadKey } = useRepo();
  const used = useRef<string | null>(null);
  useEffect(() => {
    if (!isEmpty) return;
    let isStale = false;
    void api.fetchPreparedMessage(repo.root).then((r) => {
      const key = r.success && r.data ? `${repo.root}\n${r.data}` : null;
      if (isStale || !r.success || !r.data || key === used.current) return;
      used.current = key;
      setMessage(r.data);
    });
    return () => { isStale = true; };
  }, [repo.root, reloadKey, isEmpty, setMessage]);
}

function useCommitForm() {
  const { repo, data, busy, runTask } = useRepo();
  const undo = useUndoCommit();
  const push = usePushToo();
  const [message, setMessage] = useState("");
  const { amend, canAmend, setAmend } = useAmend(message, setMessage);
  usePreparedMessage(!message.trim(), setMessage);
  const head = data.status?.head;
  const stagedCount = data.status?.staged.length ?? 0;
  const canCommit = !busy && (amend || (stagedCount > 0 && message.trim().length > 0));
  /** andPush: push after a successful commit (then the push's toast replaces the commit's Undo). */
  const submit = async (andPush = push.pushToo) => {
    if (!canCommit) return;
    const willPush = andPush && push.canPush;
    const ok = await runTask(amend ? "Amending" : "Committing", () => write.commitChanges(repo.root, message, amend), willPush ? undefined : undoableDone(head, amend, undo));
    if (ok) { setMessage(""); setAmend(false); }
    if (ok && willPush) await push.pushNow();
  };
  return { message, setMessage, amend, setAmend, canAmend, canCommit, submit, stagedCount, ...push };
}

export function CommitBox() {
  const form = useCommitForm();
  // ⌘↵ / ⌘⇧↵ with the focus elsewhere in the Changes view (the message box handles its own).
  useCommandHandlers({ commit: () => void form.submit(form.isTicked), commit_push: () => void form.submit(true) });
  return (
    <div className="commitbox">
      <textarea className="commitbox__input" value={form.message} spellCheck={false} aria-label="Commit message"
        placeholder={form.amend ? "Leave empty to keep the last message" : "Commit message"}
        onChange={(e) => form.setMessage(e.target.value)}
        onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === "Enter" && void form.submit(e.shiftKey || form.isTicked)} />
      <CommitActions form={form} />
    </div>
  );
}

const KEYS = IS_MAC ? { commit: "⌘↵", push: "⌘⇧↵" } : { commit: "Ctrl+↵", push: "Ctrl+Shift+↵" };

function buttonLabel(form: ReturnType<typeof useCommitForm>): string {
  const what = form.amend ? "Amend" : form.stagedCount > 0 ? `Commit ${form.stagedCount}` : "Commit";
  return form.pushToo ? `${what} & push` : what;
}

function CommitActions({ form }: { form: ReturnType<typeof useCommitForm> }) {
  const pushTitle = form.canPush ? `Push the branch right after committing (${KEYS.push} does it once)` : "Needs a branch and a remote";
  return (
    <div className="commitbox__row">
      <label className="check" title={form.canAmend ? "Amend the last commit" : AMEND_LOCKED}>
        <input type="checkbox" checked={form.amend} disabled={!form.canAmend} onChange={(e) => form.setAmend(e.target.checked)} />
        Amend
      </label>
      <label className="check" title={pushTitle}>
        <input type="checkbox" checked={form.pushToo} disabled={!form.canPush} onChange={(e) => form.setPushToo(e.target.checked)} />
        Push too
      </label>
      <span className="commitbox__hint" title={`${KEYS.commit} commits, ${KEYS.push} commits and pushes`}><kbd className="kbd">{KEYS.commit}</kbd></span>
      <button className="btn btn--primary" disabled={!form.canCommit} onClick={(e) => void form.submit(form.isTicked || (e.shiftKey && (IS_MAC ? e.metaKey : e.ctrlKey)))}>{buttonLabel(form)}</button>
    </div>
  );
}
