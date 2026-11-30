// Saving in the Files view. If the disk changed since opening (terminal, agent, another editor), asks whether to overwrite; on yes, saves again with the current disk hash.
// On save the editor stays (cursor and undo kept); only the modified mark clears. Repo status (changed-file marks) is reloaded.
import { useRef, type RefObject } from "react";
import type { EditorHandle } from "@/components/files/CodeEditor";
import { useDialogs } from "@/context/DialogContext";
import { useRepo } from "@/context/RepoContext";
import type { useFileContent } from "@/hooks/useFileContent";
import { api, CHANGED_ON_DISK } from "@/lib/api";
import type { Result } from "@/lib/result";
import type { FileContent } from "@/lib/types";

type FileState = ReturnType<typeof useFileContent>;

/** Asks to overwrite; on yes, saves again with the disk's current hash. On no, fails with an empty error. */
async function overwriteIfAsked(confirm: ReturnType<typeof useDialogs>["confirm"], root: string, path: string, text: string, content: FileContent): Promise<Result<FileContent>> {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const ok = await confirm({
    title: `${name} changed on disk`, confirmLabel: "Overwrite", danger: true,
    message: "Something else changed this file after you opened it (a terminal, an agent or another editor).\nOverwrite it with your version?",
  });
  if (!ok) return { success: false, error: "" };
  const fresh = await api.readFile(root, path, null);
  if (!fresh.success) return fresh;
  return api.saveFile(root, path, text, { ...content, hash: fresh.data.hash });
}

/** Ignores presses while saving (mashing ⌘S), so a second save with the old hash isn't mistaken for "changed on disk". */
export function useSaveFile(file: FileState, editor: RefObject<EditorHandle | null>) {
  const isSaving = useRef(false);
  const save = useSaveOnce(file, editor);
  return async () => {
    if (isSaving.current) return;
    isSaving.current = true;
    try { await save(); } finally { isSaving.current = false; }
  };
}

function useSaveOnce(file: FileState, editor: RefObject<EditorHandle | null>) {
  const { repo, reloadAll, notifyError } = useRepo();
  const { confirm } = useDialogs();
  return async () => {
    const shown = file.shown;
    const handle = editor.current;
    if (!shown || !handle || shown.rev || !shown.content.isEditable) return;
    const snap = handle.snapshot();
    let res = await api.saveFile(repo.root, shown.path, snap.text, shown.content);
    if (!res.success && res.error.startsWith(CHANGED_ON_DISK)) {
      res = await overwriteIfAsked(confirm, repo.root, shown.path, snap.text, shown.content);
      handle.focus();
    }
    if (!res.success) return void (res.error && notifyError(res.error));
    file.replaceContent(res.data);
    file.dismissDiskChange();
    snap.markSaved();
    void reloadAll();
  };
}
