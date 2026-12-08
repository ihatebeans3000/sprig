// Files view body: header (path, status, tabs, save), then content (view/edit) / this file's history / blame below.
// The content editor is only hidden, never unmounted, while other tabs show (unsaved edits survive).
// With unsaved edits, switching file, view, tab or repository asks first (unsavedGuard).
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useRef, useState } from "react";
import { BlameView } from "@/components/files/BlameView";
import { DefinitionPicker } from "@/components/files/DefinitionPicker";
import { FindInFiles } from "@/components/files/FindInFiles";
import { CodeEditor, type EditorHandle } from "@/components/files/CodeEditor";
import { FileHeader } from "@/components/files/FileHeader";
import { FileHistory } from "@/components/files/FileHistory";
import { UnreadableFile } from "@/components/files/UnreadableFile";
import { ImageView } from "@/components/ImagePreview";
import { isImagePath, isSvgPath, type ImageSide } from "@/lib/images";
import { useDialogs } from "@/context/DialogContext";
import { useCommandHandlers } from "@/context/ShortcutContext";
import { useFiles } from "@/context/FilesContext";
import { useRepo } from "@/context/RepoContext";
import { useFileContent } from "@/hooks/useFileContent";
import { useGoToDefinition } from "@/hooks/useGoToDefinition";
import { useBaseVersion } from "@/hooks/useBaseVersion";
import { useSaveFile } from "@/hooks/useSaveFile";
import { api } from "@/lib/api";
import { IS_TAURI, keyLabel } from "@/lib/shortcuts";
import { confirmLeave, setUnsavedCheck } from "@/lib/unsavedGuard";

type FileState = ReturnType<typeof useFileContent>;

/** Prebuilds the go-to-definition package index once per repository (so the first ⌘+click doesn't wait seconds). */
const warmed = new Set<string>();

/** ⌘⇧F: find in project, ⌘F: find in this file (same dialog, different scope). ⌘[: back to where you were before go to definition.
 *  If arriving from another view via ⌘⇧F (findRequest), opens right away. */
function useFindWindow() {
  const [scope, setScope] = useState<"project" | "file" | null>(null);
  const { goBack, selected, findRequest } = useFiles();
  const { repo } = useRepo();
  // ⌘F with a file open goes to that editor's find bar (FilePane handles it). This is only for when no file is open.
  useCommandHandlers({ find: () => setScope("project"), find_in_file: () => setScope(selected ? "file" : "project"), go_back: goBack });
  useEffect(() => { if (findRequest) setScope(findRequest.scope); }, [findRequest]);
  useEffect(() => {
    if (warmed.has(repo.root)) return;
    warmed.add(repo.root);
    void api.warmDefinitions(repo.root);
  }, [repo.root]);
  return { scope, close: () => setScope(null) };
}

export function FilesView() {
  const { selected, rev } = useFiles();
  const find = useFindWindow();
  return (
    <>
      {selected ? <FilePane path={selected} rev={rev} /> : <div className="empty-state">Pick a file on the left, or press {keyLabel("find")} to search.</div>}
      {find.scope && <FindInFiles initialScope={find.scope} onClose={find.close} />}
    </>
  );
}

/** With unsaved edits, asks before leaving. Staying returns focus to the editor (so ⌘S saves right away). */
function useUnsavedCheck(isDirty: boolean, path: string, editor: React.RefObject<EditorHandle | null>) {
  const { confirm } = useDialogs();
  useEffect(() => {
    if (!isDirty) return;
    const name = path.slice(path.lastIndexOf("/") + 1);
    const ask = () => confirm({ title: "Discard your edits?", message: `${name} has changes you haven't saved.`, confirmLabel: "Discard", danger: true });
    // Choosing discard really discards (so unsaved edits don't linger unprotected even if the navigation doesn't happen).
    const unset = setUnsavedCheck(() => ask().then((ok) => { if (ok) editor.current?.revert(); else editor.current?.focus(); return ok; }));
    const unwatch = guardWindowClose();
    return () => { unset(); unwatch(); };
  }, [isDirty, path, confirm, editor]);
}

/** Intercepts window close to ask only while there are unsaved edits (normal window close is untouched). Can't stop quitting with ⌘Q. */
function guardWindowClose(): () => void {
  if (!IS_TAURI) return () => undefined;
  const pending = getCurrentWindow().onCloseRequested(async (event) => { if (!(await confirmLeave())) event.preventDefault(); }).catch(() => null);
  return () => { void pending.then((stop) => stop?.()); };
}

/** Content, edited flag, editor handle, save. Clears the edited flag when the content changes (docKey). */
function useFilePane(path: string, rev: string | null) {
  const [isDirty, setDirty] = useState(false);
  const editor = useRef<EditorHandle | null>(null);
  const file = useFileContent(path, rev, isDirty);
  const docKey = file.shown ? `${file.shown.key}\0${file.shown.generation}` : "";
  useEffect(() => { setDirty(false); }, [docKey]);
  const save = useSaveFile(file, editor);
  useUnsavedCheck(isDirty, file.shown?.path ?? path, editor);
  return { isDirty, setDirty, editor, file, docKey, save };
}

function FilePane({ path, rev }: { path: string; rev: string | null }) {
  const { tab: picked, setTab } = useFiles();
  const { isDirty, setDirty, editor, file, docKey, save } = useFilePane(path, rev);
  useCommandHandlers({ find_in_file: () => { setTab("content"); window.setTimeout(() => editor.current?.openFind(), 0); } });
  const label = file.shown?.label ?? null, tab = label || (picked === "preview" && !isSvgPath(path)) ? "content" : picked;
  return (
    <section className="filepane">
      <FileHeader path={file.shown?.path ?? path} label={label} rev={rev} content={file.shown?.content ?? null} isDirty={isDirty} onSave={() => void save()} />
      {file.isDiskChanged && <DiskChangedBar file={file} />}
      <div className="filepane__body">
        <div className="filepane__layer" hidden={tab !== "content"}>
          <ContentBody file={file} docKey={docKey} editor={editor} onDirty={setDirty} onSave={() => void save()} />
        </div>
        {tab === "history" && <FileHistory path={path} rev={rev} />}
        {tab === "blame" && <BlameView shown={file.shown} />}
        {tab === "preview" && <ImagePane path={path} rev={rev} />}
      </div>
    </section>
  );
}

/** An image file drawn as a picture: in the working tree, or at the commit being browsed. */
function ImagePane({ path, rev }: { path: string; rev: string | null }) {
  const side: ImageSide = { path, at: rev ? { kind: "commit", rev } : { kind: "worktree" } };
  return <div className="filepane__image"><ImageView side={side} /></div>;
}

interface ContentBodyProps {
  file: FileState;
  docKey: string;
  editor: React.RefObject<EditorHandle | null>;
  onDirty: (isDirty: boolean) => void;
  onSave: () => void;
}

function ContentBody({ file, docKey, editor, onDirty, onSave }: ContentBodyProps) {
  const { jump, consumeJump, term, clearTerm } = useFiles();
  const def = useGoToDefinition(file.shown?.path ?? "", file.shown?.rev ?? null);
  const base = useBaseVersion(file.shown);
  if (file.error) return <p className="diff__notice">{file.error}</p>;
  if (!file.shown) return file.isLoading ? <p className="diff__notice">Reading…</p> : null;
  const { content, path, rev, label } = file.shown;
  if (content.text === null && isImagePath(path) && (content.reason === "binary" || content.reason === "too-large")) return <ImagePane path={path} rev={rev} />;
  if (content.text === null) return <UnreadableFile path={path} content={content} />;
  return (
    <>
      {content.lineEnding === "mixed" && <p className="filepane__strip">This file mixes CRLF and LF line endings, so it can only be viewed here.</p>}
      {def.looking && <span className="filepane__finding" role="status">Finding the definition of {def.looking}…</span>}
      <CodeEditor docKey={docKey} path={path} text={content.text} isEditable={content.isEditable && !rev} onDefinition={(name, line) => void def.go(name, line)}
        onDirtyChange={onDirty} onReady={(h) => { editor.current = h; }} onSave={onSave} jumpTo={jump?.path === path ? jump : null} onJumped={consumeJump}
        highlight={term?.path === path ? term : null} onClearHighlight={clearTerm} changesBase={rev || label ? undefined : base?.text ?? null} changesSince={base?.since} />
      {def.choice && <DefinitionPicker choice={def.choice} onOpen={(d) => def.open(def.choice?.name ?? "", d)} onClose={def.close} />}
    </>
  );
}

/** The file changed on disk while there are unsaved edits. */
function DiskChangedBar({ file }: { file: FileState }) {
  const { repo, notifyError } = useRepo();
  const reload = async () => {
    if (!file.shown) return;
    const res = await api.readFile(repo.root, file.shown.path, null);
    if (res.success) file.reloadFromDisk(res.data);
    else notifyError(res.error);
  };
  return (
    <div className="filepane__strip filepane__strip--warn" role="alert">
      <span>This file changed on disk while you were editing it.</span>
      <button className="btn btn--small" onClick={() => void reload()}>Load the disk version</button>
      <button className="btn btn--small" onClick={file.dismissDiskChange}>Keep my edits</button>
    </div>
  );
}
