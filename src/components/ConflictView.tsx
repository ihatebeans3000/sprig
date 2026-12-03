// Conflict screen: the conflicted file in the code editor, VS Code style (editorConflicts.ts): both sides tinted, and a
// small bar above each conflict to accept one side or both. Anything can also be typed by hand, and ⌘Z undoes.
// The top bar counts what is left (↑↓ jump between conflicts) and saves once none are left (the button, or ⌘S in the
// editor): the text is saved with the file's line endings and staged, which is what marks it resolved for git; until
// then it stays in Conflicts. A backup is kept first and the toast offers Restore. Unsaved work survives
// switching to another file and back (kept per file until it changes on disk).
import { Text } from "@codemirror/state";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CodeEditor, type EditorHandle } from "@/components/files/CodeEditor";
import { MergeWindow } from "@/components/MergeWindow";
import { useDialogs } from "@/context/DialogContext";
import { useRepo } from "@/context/RepoContext";
import { useOperationCommands } from "@/hooks/useOperationCommands";
import { useRestore } from "@/hooks/useRecover";
import { useWorkCommands } from "@/hooks/useWorkCommands";
import { api } from "@/lib/api";
import { keyLabel } from "@/lib/shortcuts";
import { write } from "@/lib/apiWrite";
import { conflictEditing, findConflicts, goToConflict } from "@/lib/editorConflicts";
import type { Backup } from "@/lib/recoverTypes";
import type { FileContent } from "@/lib/types";

/** Unsaved conflict edits, by repo, path and the disk version they started from. */
const drafts = new Map<string, string>();
/** The last view used (inline or side by side); the next conflicted file opens the same way. */
let preferredMode: "inline" | "sides" = "inline";

function useConflictFile(path: string) {
  const { repo, reloadKey } = useRepo();
  const [file, setFile] = useState<FileContent | null | undefined>(undefined);
  useEffect(() => {
    let isStale = false;
    void api.readFile(repo.root, path, null).then((r) => !isStale && setFile(r.success ? r.data : null));
    return () => { isStale = true; };
  }, [repo.root, path, reloadKey]);
  return file;
}

/** Whether the file can be resolved in the editor: readable text with at least one conflict. */
const canEdit = (f: FileContent | null | undefined): f is FileContent & { text: string } =>
  !!f && f.isEditable && f.text !== null && findConflicts(Text.of(f.text.split("\n"))).length > 0;

function useConflictActions(path: string, file: FileContent, editor: React.RefObject<EditorHandle | null>, draftKey: string) {
  const { repo, runTask } = useRepo();
  const { confirm } = useDialogs();
  const { restore } = useRestore();
  const withRestore = (text: string) => (backup: Backup) => ({ text, action: { label: "Restore", run: () => restore(backup) } });
  const save = async (given?: string) => {
    const text = given ?? editor.current?.snapshot().text;
    if (text === undefined) return false;
    drafts.delete(draftKey);
    return runTask("Resolving", () => write.resolveConflictText(repo.root, path, text, file), withRestore(`Resolved ${path}.`));
  };
  /** True once the markers are back. */
  const startOver = async () => {
    const ok = await confirm({ title: "Start over?", message: "Puts the conflict markers back as git wrote them. A copy of the file is kept.", confirmLabel: "Start over" });
    if (!ok) return false;
    drafts.delete(draftKey);
    return runTask("Starting over", () => write.restartConflict(repo.root, path), withRestore(`Put the conflicts in ${path} back.`));
  };
  return { save, startOver };
}

/** Text with no markers left: resolved by hand (here or in another editor), only not marked yet. */
const isResolvedText = (f: FileContent | null | undefined): f is FileContent & { text: string } => !!f && f.isEditable && f.text !== null;

/** Stages the file as it is on disk (saved as is, with a backup first), which marks it resolved. */
function MarkResolved({ path, file }: { path: string; file: FileContent & { text: string } }) {
  const { save } = useConflictActions(path, file, { current: null }, "");
  return <button className="btn btn--small btn--primary" onClick={() => void save(file.text)}>Mark resolved</button>;
}

/** No readable markers: deleted on one side, binary, or markers already edited out (then it can be marked resolved as is). */
function Fallback({ path, file }: { path: string; file: FileContent | null }) {
  const ops = useOperationCommands();
  const work = useWorkCommands();
  const resolved = isResolvedText(file) ? file : null;
  return (
    <div className="empty-state conflict__fallback">
      <p>{resolved ? "No conflict markers are left in this file. If it reads right, mark it resolved (it's staged as it is)."
        : "This conflict can't be edited here: the file was deleted on one side or isn't text."}</p>
      <div className="conflict__buttons">
        {resolved && <MarkResolved path={path} file={resolved} />}
        <button className="btn btn--small" onClick={() => void ops.resolve(path, "ours")}>Use our version</button>
        <button className="btn btn--small" onClick={() => void ops.resolve(path, "theirs")}>Use their version</button>
        <button className="btn btn--small" onClick={() => void work.openFile(path)}>Open in editor</button>
      </div>
    </div>
  );
}

interface BarProps {
  path: string;
  left: number;
  onJump: (step: 1 | -1) => void;
  onSides: () => void;
  onStartOver: () => void;
  onSave: () => void;
}

function ConflictBar({ path, left, onJump, onSides, onStartOver, onSave }: BarProps) {
  return (
    <div className="conflictbar">
      <span className="diff__path">{path}</span>
      <span className={left ? "conflictbar__left" : "conflictbar__left conflictbar__left--done"} title="Pick a side above each conflict, or edit by hand. ⌘Z undoes.">
        {left ? `${left} ${left === 1 ? "conflict" : "conflicts"} left` : "No conflicts left: save to mark it resolved"}
      </span>
      <button className="icon-btn" disabled={!left} onClick={() => onJump(-1)} title="Previous conflict" aria-label="Previous conflict">↑</button>
      <button className="icon-btn" disabled={!left} onClick={() => onJump(1)} title="Next conflict" aria-label="Next conflict">↓</button>
      <span className="conflictbar__gap" />
      <button className="btn btn--small" onClick={onSides} title="HEAD, result and the other side next to each other">Side by side</button>
      <button className="btn btn--small" onClick={onStartOver}>Start over</button>
      <button className="btn btn--small btn--primary" disabled={left > 0} onClick={onSave} title={`Save the file and stage it, which marks it resolved (${keyLabel("stage_selected")})`}>Save and mark resolved</button>
    </div>
  );
}

/**
 * Keeps unsaved work as a draft when the editor goes away, except while saving or starting over. Start over also
 * rebuilds the editor (gen), since git may write back exactly the text the editor started from.
 */
function useDrafts(file: FileContent & { text: string }, draftKey: string, act: ReturnType<typeof useConflictActions>) {
  const isDropping = useRef(false);
  const [gen, setGen] = useState(0);
  useEffect(() => { isDropping.current = false; }, [gen]);
  const keep = (text?: string) => { if (!isDropping.current && text !== undefined && text !== file.text) drafts.set(draftKey, text); };
  const drop = async (run: () => Promise<boolean>) => {
    isDropping.current = true;
    const ok = await run();
    isDropping.current = ok;
    return ok;
  };
  const save = (text?: string) => void drop(() => act.save(text));
  const startOver = () => void drop(act.startOver).then((ok) => ok && setGen((g) => g + 1));
  return { gen, keep, save, startOver };
}

/** The inline editor, or the side-by-side merge window; switching keeps the text being worked on. */
function ConflictEditor({ path, file }: { path: string; file: FileContent & { text: string } }) {
  const { repo } = useRepo();
  const draftKey = `${repo.root}\u0000${path}\u0000${file.hash}`;
  const [mode, setMode] = useState(preferredMode);
  const editor = useRef<EditorHandle | null>(null);
  const d = useDrafts(file, draftKey, useConflictActions(path, file, editor, draftKey));
  const switchTo = (next: "inline" | "sides", text?: string) => {
    d.keep(text);
    preferredMode = next;
    setMode(next);
  };
  if (mode === "sides") {
    return <MergeWindow key={d.gen} path={path} start={drafts.get(draftKey) ?? file.text} onInline={(text) => switchTo("inline", text)} onSave={d.save} onLeave={d.keep} />;
  }
  return <InlineEditor key={d.gen} path={path} file={file} draftKey={draftKey} editor={editor} d={d} onSides={() => switchTo("sides", editor.current?.snapshot().text)} />;
}

interface InlineProps {
  path: string;
  file: FileContent & { text: string };
  draftKey: string;
  editor: React.MutableRefObject<EditorHandle | null>;
  d: ReturnType<typeof useDrafts>;
  onSides: () => void;
}

/** ⌘S in the editor: saves and marks resolved once no conflicts are left, else says how many are. */
function useSaveKey(left: number, d: ReturnType<typeof useDrafts>) {
  const { notifyError } = useRepo();
  return () => (left > 0 ? notifyError(`${left} ${left === 1 ? "conflict is" : "conflicts are"} left. Pick a side for each first.`, "Not resolved yet") : void d.save());
}

function InlineEditor({ path, file, draftKey, editor, d, onSides }: InlineProps) {
  const start = useMemo(() => drafts.get(draftKey) ?? file.text, [draftKey, file.text]);
  const [left, setLeft] = useState(() => findConflicts(Text.of(start.split("\n"))).length);
  const extensions = useMemo(() => conflictEditing(setLeft), []);
  const onSaveKey = useSaveKey(left, d);
  const keep = useRef(d.keep);
  useLayoutEffect(() => { keep.current = d.keep; });
  // The handle is kept after the editor closes (its last text is still readable), so leaving can keep a draft.
  useEffect(() => () => keep.current(editor.current?.snapshot().text), [draftKey, editor]);
  return (
    <div className="conflicts">
      <ConflictBar path={path} left={left} onJump={(s) => editor.current?.withView((v) => goToConflict(v, s))}
        onSides={onSides} onStartOver={d.startOver} onSave={() => d.save()} />
      <CodeEditor docKey={draftKey} path={path} text={start} isEditable extensions={extensions} onSave={onSaveKey} onReady={(h) => { if (h) editor.current = h; }} />
    </div>
  );
}

export function ConflictView({ path }: { path: string }) {
  const file = useConflictFile(path);
  if (file === undefined) return <div className="empty-state">Reading the conflict…</div>;
  return canEdit(file) ? <ConflictEditor path={path} file={file} /> : <Fallback path={path} file={file} />;
}
