// Conflict screen for a conflicted file: each conflict shows both sides under the names git wrote in the markers (in a
// rebase "HEAD" is the branch being rebased onto, so names beat "mine/theirs"), with buttons to take one side, both, or
// write your own. "Save and mark resolved" writes the file and stages it; a backup is kept and the toast offers Restore.
import { useEffect, useState } from "react";
import { useDialogs } from "@/context/DialogContext";
import { useRepo } from "@/context/RepoContext";
import { useOperationCommands } from "@/hooks/useOperationCommands";
import { useRestore } from "@/hooks/useRecover";
import { useWorkCommands } from "@/hooks/useWorkCommands";
import { write } from "@/lib/apiWrite";
import type { ConflictPart, Resolution } from "@/lib/conflictTypes";

type Conflict = Extract<ConflictPart, { kind: "conflict" }>;

const short = (label: string) => (label.length > 28 ? `${label.slice(0, 27)}…` : label);

/** What a resolution puts in the file (for the preview). */
function resultOf(c: Conflict, r: Resolution): string {
  if (r.use === "custom") return r.text;
  return r.use === "ours" ? c.ours : r.use === "theirs" ? c.theirs : r.use === "oursThenTheirs" ? c.ours + c.theirs : c.theirs + c.ours;
}

function useConflict(path: string) {
  const { repo, reloadKey } = useRepo();
  const [parts, setParts] = useState<ConflictPart[] | null | undefined>(undefined);
  const [choices, setChoices] = useState<(Resolution | null)[]>([]);
  useEffect(() => {
    let isStale = false;
    void write.readConflict(repo.root, path).then((r) => {
      if (isStale) return;
      const p = r.success ? r.data : null;
      setParts(p);
      setChoices((p ?? []).filter((x) => x.kind === "conflict").map(() => null));
    });
    return () => { isStale = true; };
  }, [repo.root, path, reloadKey]);
  const choose = (i: number, r: Resolution | null) => setChoices((cs) => cs.map((c, k) => (k === i ? r : c)));
  return { parts, choices, choose };
}

/** Long unchanged stretches fold to their first and last lines. */
function TextPart({ text }: { text: string }) {
  const [isOpen, setOpen] = useState(false);
  const lines = text.replace(/\n$/, "").split("\n");
  if (!text) return null;
  if (isOpen || lines.length <= 8) return <pre className="conflict__text">{lines.join("\n")}</pre>;
  return (
    <pre className="conflict__text">
      {lines.slice(0, 3).join("\n")}
      {"\n"}<button className="link-btn conflict__fold" onClick={() => setOpen(true)}>… {lines.length - 6} unchanged lines</button>{"\n"}
      {lines.slice(-3).join("\n")}
    </pre>
  );
}

function Side({ label, text }: { label: string; text: string }) {
  return (
    <div className="conflict__side">
      <div className="conflict__label" title={label}>{short(label)}</div>
      <pre className="conflict__code">{text || " "}</pre>
    </div>
  );
}

function ChoiceButtons({ c, onPick }: { c: Conflict; onPick: (r: Resolution) => void }) {
  const [o, t] = [short(c.oursLabel), short(c.theirsLabel)];
  return (
    <div className="conflict__buttons">
      <button className="btn btn--small" onClick={() => onPick({ use: "ours" })}>Use {o}</button>
      <button className="btn btn--small" onClick={() => onPick({ use: "theirs" })}>Use {t}</button>
      <button className="btn btn--small" onClick={() => onPick({ use: "oursThenTheirs" })}>Both, {o} first</button>
      <button className="btn btn--small" onClick={() => onPick({ use: "theirsThenOurs" })}>Both, {t} first</button>
      <button className="btn btn--small" onClick={() => onPick({ use: "custom", text: c.ours })}>Edit…</button>
    </div>
  );
}

interface CardProps {
  c: Conflict;
  n: number;
  total: number;
  choice: Resolution | null;
  onChoose: (r: Resolution | null) => void;
}

function ConflictCard({ c, n, total, choice, onChoose }: CardProps) {
  return (
    <section className={choice ? "conflict conflict--done" : "conflict"}>
      <div className="conflict__head">Conflict {n} of {total}{choice && <button className="link-btn" onClick={() => onChoose(null)}>Change</button>}</div>
      {!choice && <div className="conflict__sides"><Side label={c.oursLabel} text={c.ours} /><Side label={c.theirsLabel} text={c.theirs} /></div>}
      {!choice && <ChoiceButtons c={c} onPick={onChoose} />}
      {choice?.use === "custom"
        ? <textarea className="input conflict__edit" rows={Math.min(14, Math.max(3, choice.text.split("\n").length + 1))} value={choice.text}
            aria-label={`Text for conflict ${n}`} onChange={(e) => onChoose({ use: "custom", text: e.target.value })} />
        : choice && <pre className="conflict__code conflict__result">{resultOf(c, choice) || "(nothing)"}</pre>}
    </section>
  );
}

function useConflictActions(path: string, choices: (Resolution | null)[]) {
  const { repo, runTask } = useRepo();
  const { confirm } = useDialogs();
  const { restore } = useRestore();
  const withRestore = (text: string) => (backup: Parameters<typeof restore>[0]) => ({ text, action: { label: "Restore", run: () => restore(backup) } });
  const save = () => void runTask("Resolving", () => write.resolveConflictParts(repo.root, path, choices as Resolution[]), withRestore(`Resolved ${path}.`));
  const startOver = async () => {
    const ok = await confirm({ title: "Start over?", message: "Puts the conflict markers back as git wrote them. A copy of the file is kept.", confirmLabel: "Start over" });
    if (ok) void runTask("Starting over", () => write.restartConflict(repo.root, path), withRestore(`Put the conflicts in ${path} back.`));
  };
  return { save, startOver };
}

/** No readable markers: deleted on one side, binary, or markers already edited by hand. */
function Fallback({ path }: { path: string }) {
  const ops = useOperationCommands();
  const work = useWorkCommands();
  return (
    <div className="empty-state conflict__fallback">
      <p>This conflict can't be shown side by side: the file was deleted on one side, isn't text, or its markers were edited.</p>
      <div className="conflict__buttons">
        <button className="btn btn--small" onClick={() => void ops.resolve(path, "ours")}>Use our version</button>
        <button className="btn btn--small" onClick={() => void ops.resolve(path, "theirs")}>Use their version</button>
        <button className="btn btn--small" onClick={() => void work.openFile(path)}>Open in editor</button>
      </div>
    </div>
  );
}

function Parts({ parts, choices, choose }: { parts: ConflictPart[]; choices: (Resolution | null)[]; choose: (i: number, r: Resolution | null) => void }) {
  let k = -1;
  return (
    <div className="conflicts__body">
      {parts.map((p, i) => {
        if (p.kind === "text") return <TextPart key={i} text={p.text} />;
        const at = ++k;
        return <ConflictCard key={i} c={p} n={at + 1} total={choices.length} choice={choices[at]} onChoose={(r) => choose(at, r)} />;
      })}
    </div>
  );
}

export function ConflictView({ path }: { path: string }) {
  const { parts, choices, choose } = useConflict(path);
  const act = useConflictActions(path, choices);
  if (parts === undefined) return <div className="empty-state">Reading the conflict…</div>;
  if (parts === null) return <Fallback path={path} />;
  const done = choices.filter(Boolean).length;
  return (
    <div className="conflicts">
      <div className="diff__head"><span className="diff__path">{path}</span><span className="muted">{done} of {choices.length} conflicts resolved</span></div>
      <Parts parts={parts} choices={choices} choose={choose} />
      <div className="conflicts__foot">
        <button className="btn btn--small" onClick={() => void act.startOver()}>Start over</button>
        <button className="btn btn--small btn--primary" disabled={done < choices.length} onClick={act.save}>Save and mark resolved</button>
      </div>
    </div>
  );
}
