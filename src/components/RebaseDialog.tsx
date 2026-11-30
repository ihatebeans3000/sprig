// "Edit history": reorder, reword, squash, fix up or drop the commits from a chosen one up to HEAD (interactive rebase).
// Rows run oldest first, the order they are applied in. After the rewrite the toast offers Undo (the branch moves back).
import { useEffect, useState } from "react";
import { useRepo } from "@/context/RepoContext";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { recoverApi } from "@/lib/apiRecover";
import { write } from "@/lib/apiWrite";
import { shortenOid } from "@/lib/format";
import type { PlanCommit, RebaseAction, RebasePlan, RebaseStep } from "@/lib/rebaseTypes";

interface Row {
  commit: PlanCommit;
  action: RebaseAction;
  message: string;
}

const ACTIONS: { id: RebaseAction; label: string }[] = [
  { id: "pick", label: "Pick" }, { id: "reword", label: "Reword" }, { id: "squash", label: "Squash into above" },
  { id: "fixup", label: "Fixup into above" }, { id: "drop", label: "Drop" },
];

const needsMessage = (a: RebaseAction) => a === "reword" || a === "squash";

/** The nearest row above that isn't dropped (where a squash or fixup goes). */
function keptAbove(rows: Row[], i: number): number {
  for (let j = i - 1; j >= 0; j--) if (rows[j].action !== "drop") return j;
  return -1;
}

/** A squash starts with the messages of both commits; switching back restores the commit's own message. */
function withAction(rows: Row[], i: number, action: RebaseAction): Row[] {
  const next = rows.map((r) => ({ ...r }));
  const j = keptAbove(next, i);
  next[i].action = action;
  next[i].message = action === "squash" && j >= 0 ? `${next[j].message}\n\n${next[i].commit.message}` : next[i].commit.message;
  return next;
}

function moved(rows: Row[], i: number, step: -1 | 1): Row[] {
  const next = [...rows];
  [next[i], next[i + step]] = [next[i + step], next[i]];
  return next;
}

/** Why the rewrite can't start yet, or null. */
function problemOf(rows: Row[]): string | null {
  const first = rows.find((r) => r.action !== "drop");
  if (!first) return "Keep at least one commit.";
  if (first.action === "squash" || first.action === "fixup") return "The first kept commit can't be squashed: there is nothing above it.";
  if (rows.some((r) => needsMessage(r.action) && !r.message.trim())) return "Write a message for each reworded or squashed commit.";
  return null;
}

const stepsOf = (rows: Row[]): RebaseStep[] => rows.map((r) => ({ oid: r.commit.oid, action: r.action, message: needsMessage(r.action) ? r.message : null }));

/** Loads the commits once; each starts as Pick with its own message. */
function usePlan(from: string) {
  const { repo } = useRepo();
  const [plan, setPlan] = useState<RebasePlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    void write.rebasePlan(repo.root, from).then((r) => {
      if (!r.success) return setError(r.error);
      setPlan(r.data);
      setRows(r.data.commits.map((commit) => ({ commit, action: "pick", message: commit.message })));
    });
  }, [repo.root, from]);
  return { plan, error, rows, setRows };
}

function useRebase(from: string, onClose: () => void) {
  const { repo, runTask } = useRepo();
  const { plan, error, rows, setRows } = usePlan(from);
  const undo = (head: string) => void runTask("Moving branch back", () => recoverApi.restoreBranch(repo.root, head), () => "The history is back as it was.");
  const start = () => {
    if (!plan) return;
    const head = plan.commits[plan.commits.length - 1].oid;
    onClose();
    void runTask("Rewriting history", () => write.rebaseRewrite(repo.root, plan, stepsOf(rows)), (outcome) => (outcome === "stopped"
      ? "Stopped at a conflict. Resolve it, then Continue (or Abort to go back)."
      : { text: "Rewrote the history.", action: { label: "Undo", run: () => undo(head) } }));
  };
  return { plan, error, rows, setRows, start };
}

function MoveButtons({ i, count, onMove }: { i: number; count: number; onMove: (step: -1 | 1) => void }) {
  return (
    <span className="rebase__move">
      <button className="icon-btn" disabled={i === 0} onClick={() => onMove(-1)} aria-label="Move up" title="Move up">↑</button>
      <button className="icon-btn" disabled={i === count - 1} onClick={() => onMove(1)} aria-label="Move down" title="Move down">↓</button>
    </span>
  );
}

function RowView({ row, i, rows, setRows }: { row: Row; i: number; rows: Row[]; setRows: (r: Row[]) => void }) {
  const isDropped = row.action === "drop";
  return (
    <div className={isDropped ? "rebase__row rebase__row--dropped" : "rebase__row"}>
      <div className="rebase__line">
        <MoveButtons i={i} count={rows.length} onMove={(step) => setRows(moved(rows, i, step))} />
        <select className="input select rebase__action" value={row.action} aria-label={`Action for ${row.commit.subject}`}
          onChange={(e) => setRows(withAction(rows, i, e.target.value as RebaseAction))}>
          {ACTIONS.map((a) => <option key={a.id} value={a.id} disabled={i === 0 && (a.id === "squash" || a.id === "fixup")}>{a.label}</option>)}
        </select>
        <code className="rebase__oid">{shortenOid(row.commit.oid)}</code>
        <span className="rebase__subject">{row.commit.subject}</span>
        <span className="rebase__author">{row.commit.author}</span>
        {needsMessage(row.action) && <textarea className="input rebase__message" rows={3} value={row.message} aria-label="Commit message"
          onChange={(e) => setRows(rows.map((r, k) => (k === i ? { ...r, message: e.target.value } : r)))} />}
      </div>
    </div>
  );
}

function Foot({ count, problem, canStart, onClose, onStart }: { count: number; problem: string | null; canStart: boolean; onClose: () => void; onStart: () => void }) {
  return (
    <div className="rebase__foot">
      <span className="rebase__problem">{problem}</span>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn btn--primary" disabled={!canStart} onClick={onStart}>Rewrite {count === 1 ? "1 commit" : `${count} commits`}</button>
    </div>
  );
}

export function RebaseDialog({ from, onClose }: { from: string; onClose: () => void }) {
  const { data } = useRepo();
  const r = useRebase(from, onClose);
  useEscapeKey(onClose);
  const problem = problemOf(r.rows);
  const pushed = r.plan?.isPushed ? " Some of these commits are already pushed: you'll need to force-push afterwards." : "";
  return (
    <div className="overlay overlay--top" onMouseDown={onClose}>
      <div className="rebase" role="dialog" aria-modal="true" aria-label="Edit history" onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="recover__title">Edit history of {data.status?.head.branch ?? "HEAD"}</h2>
        <p className="recover__note">Applied top to bottom, oldest first. Uncommitted changes are set aside and put back afterwards.{pushed}</p>
        {r.error && <p className="pref__error">{r.error}</p>}
        <div className="rebase__list">{r.rows.map((row, i) => <RowView key={row.commit.oid} row={row} i={i} rows={r.rows} setRows={r.setRows} />)}</div>
        <Foot count={r.rows.length} problem={r.rows.length > 0 ? problem : null} canStart={!!r.plan && !problem} onClose={onClose} onStart={r.start} />
      </div>
    </div>
  );
}
